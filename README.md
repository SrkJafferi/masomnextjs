# MASOM

A modern community-organization web platform and lightweight CMS built with Next.js and Supabase.

MASOM (**Midwest Association of Shia Organized Muslims**) is a community organization in Chicago, IL. This repository is the platform behind its public website — a content-driven public site combined with an authenticated, database-backed admin panel — and is being maintained as a reusable base for other community and nonprofit organizations that need the same shape of thing without a heavyweight CMS.

Live site: **<https://www.masom.com>**

![MASOM brand artwork — the organisation's social preview image, built from the official logo](public/og-image-masom.png)

_The image above is the organisation's own social-preview artwork from `public/`. This README deliberately contains no admin-panel screenshots, because those would expose real email addresses, unpublished content and internal records. Visit the live site for the public experience._

---

## Table of contents

- [Overview](#overview)
- [Features](#features)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [Repository structure](#repository-structure)
- [Getting started](#getting-started)
- [Environment variables](#environment-variables)
- [Supabase setup](#supabase-setup)
- [CMS / admin](#cms--admin)
- [Database & RLS](#database--rls)
- [Development](#development)
- [Deployment](#deployment)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [Security](#security)
- [License](#license)

---

## Overview

The organization previously ran on WordPress. This project replaces that with a small, purpose-built platform:

- **A modern public website** — server-rendered, responsive, accessible, and fast, with content that comes from the database rather than a page builder.
- **A lightweight content administration panel** — the handful of things the organization actually edits (hero banners, upcoming programs, announcements, the Hijri calendar and daily prayer timings, contact messages, newsletter subscribers, donation intents, site settings) behind a single authenticated admin area.
- **Postgres as the source of truth** — schema, row-level security, and storage policies are defined as reproducible SQL migrations in this repository, not clicked together in a dashboard.
- **A community/nonprofit use case first** — no commerce, no multi-tenant billing, no plugin marketplace. Just a public site plus the small CMS it needs.

The code is written as a reusable platform rather than a one-off site: configuration, features, and Supabase access are separated into modules, and organization-specific values (contact details, social links, brand assets, navigation) live in a single config layer.

> **Scope note:** this is an actively maintained project, not a demo or a template dump. The public site is in production. The README describes what is implemented today; anything not yet built is listed under [Roadmap](#roadmap).

## Features

Everything below exists in the current codebase.

### Public website

- Responsive public website (homepage, mission, members, MIS, contacts, events schedule, forms, donate, Hijri calendar 2026, private program application)
- Homepage hero slider driven by the CMS, with optional eyebrow text, description and per-banner calls to action
- Announcements news ticker with start/expiry windows
- Upcoming programs section with posters, dates and detail links
- Hijri + Gregorian calendar views (year and month), with events and daily prayer timings
- Prayer timing display: header bar, "today" section and a live next-prayer countdown
- YouTube "Live & recent streams" section backed by the YouTube Data API
- Donation page with the organization's approved payment details and a Zelle QR asset
- Contact form and newsletter signup with server-side validation, honeypot fields and a lightweight math captcha
- Private program application form (email-delivered, not stored publicly)
- AI support assistant widget that answers questions from CMS content (events, prayer times, programs, donation info) through a tool-calling loop
- CMS-controlled website popup (site settings)
- Accessibility-aware navigation: skip link, keyboard-operable menus, labelled controls, visible focus states
- SEO plumbing: metadata builders, JSON-LD, sitemap, robots, Open Graph images

### Content administration

- Supabase Auth admin login with a server-side guard on every admin route
- Banners (hero slider): upload to Storage or reference an external CDN URL
- Programs: poster upload or media-library selection, dates, visibility
- Announcements: message, optional link, active flag, start/expiry window, ordering
- Calendar: days, Hijri month overrides, recurring Hijri events, daily prayer timings
- Contact messages inbox with CSV export
- Newsletter subscribers with CSV export
- Donation intents review
- Site settings (including the popup)
- Activity log and login audit (recent activity and recent sign-in surfaced on the dashboard)
- Published / draft / in-window content logic — `is_active` plus optional `starts_at` / `expires_at`, evaluated server-side

### Platform

- Row-level security on every CMS table: public read of published content, admin-only writes
- Supabase Storage uploads with public read and admin-only write policies (`banners`, `programs`, `popup` buckets)
- Supabase migrations kept in-repo and idempotent
- Server-side environment validation (Zod) with lazy Supabase configuration, so the app builds and runs before Supabase is set up
- Graceful fallbacks: if the CMS is unreachable or empty, the homepage renders built-in reference content instead of breaking
- Vercel-ready architecture

## Tech stack

| Area            | Choice                                                                  |
| --------------- | ----------------------------------------------------------------------- |
| Framework       | Next.js 15.5 (App Router, Turbopack dev, Server Actions)                |
| UI              | React 19, Tailwind CSS 4, shadcn/ui on Radix primitives, Lucide, Motion |
| Language        | TypeScript 5 (`strict`, `no-explicit-any` enforced by ESLint)           |
| Data            | Supabase — PostgreSQL, Auth, Storage, Row-Level Security                |
| Validation      | Zod 4, React Hook Form                                                  |
| Email           | Resend (contact notifications, donation notifications, private program) |
| Documents       | `pdf-lib` for generated calendar PDFs                                   |
| Quality         | ESLint 9 (`next/core-web-vitals` + `next/typescript`), Prettier         |
| Runtime         | Node.js ≥ 20.9                                                          |
| Package manager | npm (`package-lock.json`)                                               |

## Architecture

Two surfaces over one database.

```text
Public visitor                          Administrator
      │                                       │
      ▼                                       ▼
Next.js App Router (public routes)      Next.js admin routes
      │  server components                    │  Supabase Auth (cookie session)
      │  server actions                        │  requireAdmin() guard
      ▼                                       ▼
Supabase anon key  ──────────►  PostgreSQL  ◄──────────  Supabase service role
(RLS: public read of             + RLS                  (server-only; Storage
 published content)                                     writes, admin tasks)
                                  ▲
                                  │
                          Supabase Storage
                    (banners / programs / popup)
```

- **Public reads** go through the anon key and are filtered by RLS — a public visitor can only ever see content that is active and inside its scheduling window.
- **Admin writes** are gated twice: the route requires an authenticated admin session, and RLS independently requires `is_admin()` for the write.
- **The service-role key is server-only.** It is never read in client code (`getSupabaseServiceRoleKey()` throws if called in the browser) and is used only by server-side admin tasks and seed scripts.
- **Content is CMS-first with a local fallback.** Homepage data falls back to in-repo reference content when the database is unreachable or empty.

More detail, including the content publishing flow, is in [`docs/architecture.md`](docs/architecture.md).

## Repository structure

```text
src/
  app/
    (website)/            public routes (homepage, calendar, donate, contacts, …)
    admin/                admin login + authenticated dashboard routes
    api/                  chat, calendar export, admin CSV exports
    layout.tsx            root layout — fonts, metadata, JSON-LD, skip link
    globals.css           design tokens + global styling
  components/
    admin/                admin shell, sidebar, stat cards, status badges
    layout/               header, footer, navigation, top bar
    ui/                   shadcn/ui primitives
    website/              public-site chrome (popup, back-to-top, reveal, …)
    seo/                  structured-data helper
  config/                 env access, organization/site data, navigation
  features/               one folder per feature module:
    announcements/ banners/ calendar/ prayer-calendar/ programs/ home/
    assistant/ auth/ contact/ donations/ newsletter/ private-program/
    site-settings/ youtube/
  lib/
    ai/                   OpenAI-compatible provider client
    auth/                 login audit
    cms/                  activity log, validation helpers, logging
    media/                Supabase Storage helpers
    pdf/                  generated calendar PDFs
    security/             math captcha
    seo/ supabase/ format/ geo/
supabase/
  migrations/             ordered, idempotent SQL migrations (schema + RLS + storage)
  README.md               database setup walkthrough
scripts/                  seed and maintenance scripts (npm run seed:cms, …)
public/                   brand, hero, program and form assets
refernece/                exported legacy WordPress homepage used as content reference
docs/                     architecture notes
```

Feature modules own their own components, server actions, queries, schemas and types, so a module can be read (or removed) in isolation.

## Getting started

### Prerequisites

- **Node.js ≥ 20.9** (`.nvmrc`-free; the version is declared in `package.json` → `engines`)
- **npm** (the repo ships `package-lock.json`; do not introduce another package manager)
- A **Supabase project** (free tier is fine) for anything beyond the static public shell

### Install and run

```bash
git clone https://github.com/SrkJafferi/masonredesign.git
cd masonredesign
npm install
cp .env.example .env.local   # then fill in the values
npm run dev
```

Open <http://localhost:3000>.

Supabase environment is validated lazily, so `npm run dev` works before Supabase is configured — the homepage serves its built-in fallback content instead of failing. A production build is stricter: `npm run build` prerenders the admin routes, which read Supabase during prerender, so it needs a configured project (see [CI](#development) for what runs without one).

## Environment variables

Copy [`.env.example`](.env.example) to `.env.local` and fill it in. Real environment files are git-ignored; `.env.example` contains names and comments only.

**Public (shipped to the browser — must be safe to expose):**

| Variable                        | Purpose                                                  |
| ------------------------------- | -------------------------------------------------------- |
| `NEXT_PUBLIC_SITE_URL`          | Canonical site origin used for metadata, sitemap, robots |
| `NEXT_PUBLIC_SUPABASE_URL`      | Supabase project URL                                     |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon key (RLS-scoped)                           |

**Server-only (never prefix with `NEXT_PUBLIC_`, never import in client code):**

| Variable                               | Purpose                                                                                  |
| -------------------------------------- | ---------------------------------------------------------------------------------------- |
| `SUPABASE_SERVICE_ROLE_KEY`            | Admin/service access — Storage writes, seed scripts, admin tasks                         |
| `YOUTUBE_API_KEY`                      | YouTube Data API — homepage live/recent streams                                          |
| `RESEND_API_KEY`                       | Resend — contact, donation and private-program email                                     |
| `RESEND_FROM_EMAIL`                    | Verified sender for contact + donation email                                             |
| `DONATION_NOTIFICATION_EMAIL`          | Donation notification recipient                                                          |
| `OPENROUTER_API_KEY`                   | AI support assistant (any OpenAI-compatible provider; `AI_API_KEY` accepted as an alias) |
| `AI_PROVIDER` `AI_BASE_URL` `AI_MODEL` | Assistant provider configuration                                                         |

**Optional:**

| Variable                                                | Purpose                                                            |
| ------------------------------------------------------- | ------------------------------------------------------------------ |
| `CONTACT_NOTIFICATION_EMAIL`                            | Contact-form recipient (defaults to the published secretary inbox) |
| `DONATION_AUTO_REPLY_ENABLED`                           | Set `false` to disable the courtesy auto-reply to donors           |
| `PRIVATE_PROGRAM_FROM_EMAIL` `PRIVATE_PROGRAM_TO_EMAIL` | Override the private-program sender/recipient                      |

> **Security:** `SUPABASE_SERVICE_ROLE_KEY` bypasses row-level security. It must never be exposed client-side, committed, or pasted into an issue. Every feature degrades safely when a server-only variable is missing — email is best-effort, and the assistant falls back to its CMS message.

## Supabase setup

The full walkthrough lives in [`supabase/README.md`](supabase/README.md). In short:

1. **Create a project** at [supabase.com](https://supabase.com) and copy the project URL + anon key into `.env.local`.
2. **Apply the migrations** in `supabase/migrations/` — either with the Supabase CLI (`npx supabase login`, `npx supabase link --project-ref <project-ref>`, `npx supabase db push`) or by running the files in order in the dashboard SQL editor. The migrations are idempotent, so re-running is safe. They create the tables, indexes, RLS policies and the `banners`, `programs` and `popup` storage buckets. If the CLI reports that the project is not initialised, run `npx supabase init` first — this repository does not commit a `supabase/config.toml`.
3. **Create an admin user.** Admin access uses Supabase Auth only — no passwords are stored in application tables. Create the user in the dashboard (or let them sign up), which creates a `profiles` row with role `viewer`, then promote it:

   ```sql
   update public.profiles
   set role = 'admin'
   where id = (select id from auth.users where email = 'you@example.com');
   ```

   Disabling public sign-ups in the dashboard is recommended.

4. **Seed starting content (optional).** `npm run seed:cms` uploads the reference hero/program images and inserts matching rows so the CMS starts populated instead of empty. The script is idempotent.

Never commit real credentials. Apply the migrations with a database password entered interactively; `SUPABASE_SERVICE_ROLE_KEY` alone cannot run DDL.

## CMS / admin

The admin area lives at `/admin` and requires an authenticated user with `role = 'admin'` in `public.profiles`.

| Module           | What it manages                                                                                                                               |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Banners          | Homepage hero slides — image (Storage upload or external URL), eyebrow, title, description, CTA buttons, ordering, active + scheduling window |
| Programs         | Upcoming programs — title, description, poster (upload or media library), dates, visibility                                                   |
| Announcements    | News ticker messages — text, optional link, ordering, active + scheduling window                                                              |
| Calendar         | Calendar days, Hijri month overrides, recurring Hijri events, daily prayer timings                                                            |
| Contact messages | Inbox of contact-form submissions + CSV export                                                                                                |
| Newsletter       | Subscribers (consent recorded) + CSV export                                                                                                   |
| Donation intents | Review of submitted donation intents                                                                                                          |
| Site settings    | Organization-level settings, including the website popup                                                                                      |

The dashboard also surfaces recent activity, the most recent admin sign-in (with coarse geo/browser context) and today's prayer timings.

**Access model:** a `profiles` row is created for every auth user with role `viewer`; only `admin` can sign into `/admin` and write content. The guard is enforced server-side on every admin route, and RLS enforces the same rule in the database — hiding routes is not the only protection.

## Database & RLS

All schema lives in `supabase/migrations/` as ordered, idempotent SQL. The security model is deliberately simple:

- **Public read** — anon and authenticated roles can read banners, programs and announcements that are active and within their scheduling window, plus public calendar data.
- **Admin write** — insert/update/delete on CMS tables requires `public.is_admin()`, which resolves the caller through `auth.uid()` and the `profiles` role.
- **Storage** — the `banners`, `programs` and `popup` buckets are publicly readable; writes require `is_admin()`.
- **Audit** — admin actions and logins are recorded in dedicated audit tables.

Changing a policy is a security-sensitive change: it belongs in a new migration file and should be reviewed as such (see [CONTRIBUTING.md](CONTRIBUTING.md)).

## Development

Scripts that exist in `package.json`:

| Script                  | Description                                         |
| ----------------------- | --------------------------------------------------- |
| `npm run dev`           | Dev server (Turbopack)                              |
| `npm run build`         | Production build                                    |
| `npm start`             | Serve the production build                          |
| `npm run lint`          | ESLint (`next/core-web-vitals` + `next/typescript`) |
| `npm run lint:fix`      | ESLint with `--fix`                                 |
| `npm run typecheck`     | `tsc --noEmit`                                      |
| `npm run format`        | Prettier write                                      |
| `npm run format:check`  | Prettier check                                      |
| `npm run seed:cms`      | Seed CMS content (needs `.env.local`)               |
| `npm run seed:calendar` | Seed calendar data (needs `.env.local`)             |
| `npm run ai:test`       | Probe the configured assistant provider             |
| `npm run convert:logos` | Re-encode brand logo assets                         |

Before opening a pull request, run `npm run typecheck`, `npm run lint`, `npm run format:check` and `npm run build`. CI runs the first three on every push and pull request — it deliberately does **not** run the build, because the build prerenders the admin routes and therefore needs a configured Supabase project; the reasoning is documented in [`.github/workflows/ci.yml`](.github/workflows/ci.yml). Run the build locally with `.env.local` in place.

> **Formatting:** the whole tree is Prettier-formatted and `npm run format:check` is enforced in CI, so run `npm run format` before pushing.

### Design tokens

Brand values live in `src/app/globals.css` as semantic tokens. Prefer `bg-primary`, `text-muted-foreground`, `border-border` over raw hex values. Layout containers: `container-page` (1400px) and `container-content` (1200px).

## Deployment

The site runs on Vercel behind Cloudflare, with Supabase as the database. Deployment is not required to contribute.

To deploy your own instance:

1. Import the repository into Vercel (framework preset: Next.js; no custom build command needed).
2. Add the environment variables from [`.env.example`](.env.example) to the project — public variables for the client, server-only variables as encrypted secrets.
3. Set `NEXT_PUBLIC_SITE_URL` to your production origin so metadata, sitemap and Open Graph URLs are correct.
4. Apply the Supabase migrations to your own project (see above) before first use.

No production credentials, account identifiers or infrastructure configuration are published in this repository.

## Roadmap

Planned and explicitly **not** implemented yet:

- **Automated test suite** — unit and integration coverage. Verification today is `npm run typecheck` + `npm run lint` (locally and in CI) plus a production build run with Supabase configured.
- **Automated prayer-time sourcing** — daily timings are currently maintained in the CMS calendar module; importing or calculating them automatically is future work.
- **Expanded media management** — a shared media library across content modules (programs already has one; banners and the popup use direct upload).
- **Newsletter delivery** — subscribers are collected, consented and exportable; sending campaigns from the platform is not implemented.
- **Additional content modules** as the organization's needs grow.

Items here are intentions, not commitments, and nothing in this list should be read as shipped.

## Contributing

Contributions are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md) for the workflow, coding style, and the checks a pull request is expected to pass. By participating you agree to the [Code of Conduct](CODE_OF_CONDUCT.md).

## Security

Please do **not** report vulnerabilities in public issues. See [SECURITY.md](SECURITY.md) for private reporting and for the project's handling of secrets, service-role keys and RLS.

## License

The source code is licensed under the [MIT License](LICENSE).

Organization trademarks, logos, photographs, written content, PDF forms and other third-party media included in `public/` (or referenced by the site) are **not** covered by the MIT License and may be subject to separate rights. Brand assets are kept in the repository because the public site needs them — if you fork this project, replace them with your own.

`refernece/` contains an export of the organization's legacy WordPress homepage, kept only as a content and visual-identity reference for development. It is not part of the build and is not covered by the MIT License.
