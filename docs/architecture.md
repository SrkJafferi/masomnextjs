# Architecture

A short tour of how MASOM is put together. It is deliberately small: one Next.js application, one Postgres database, and a strict separation between public reads and admin writes.

## The shape of it

```mermaid
flowchart TB
  subgraph Public["Public surface"]
    PV[Visitor] --> PW["Next.js public routes<br/>(server components)"]
    PW --> PF["Server actions<br/>(forms, newsletter, donations)"]
  end

  subgraph Admin["Admin surface"]
    AD[Administrator] --> AW["Next.js admin routes<br/>/admin/*"]
    AW --> AG["requireAdmin() guard"]
    AW --> AA["Server actions<br/>(content mutations)"]
  end

  subgraph Supabase["Supabase"]
    DB[("PostgreSQL<br/>+ Row-Level Security")]
    AUTH["Auth<br/>(cookie session)"]
    ST["Storage<br/>banners / programs / popup"]
  end

  PW -->|anon key| DB
  PF -->|anon key| DB
  AG --> AUTH
  AA -->|session| DB
  AA -->|service role, server-only| ST
  DB --> ST
```

Two entry points, one database. Nothing else.

## Rendering and data flow

- **Public pages are server-rendered.** Data is fetched in server components through a server-only Supabase client, so the browser never receives a database credential beyond the public anon key.
- **Public reads are cached.** Supabase reads go through a fetch wrapper with a one-hour revalidation window and cache tags. Admin mutations call `revalidatePath()` / `revalidateTag()` for the affected public routes, so content changes appear immediately and cached reads stay cheap.
- **The homepage is dynamic** (`revalidate = 0`), because it composes several CMS-driven sections and the live next-prayer countdown.
- **Forms post to server actions**, which validate with Zod before touching the database. Client-side validation mirrors the same schema but is never trusted.
- **The assistant** (`/api/chat`) is a Node.js route handler that runs a tool-calling loop against an OpenAI-compatible provider. Tools expose read-only views of CMS content (events, prayer times, programs, donation details), so the model answers from data rather than inventing it. It degrades to a static CMS message when no provider key is configured.

## Content publishing flow

```mermaid
sequenceDiagram
  participant A as Admin
  participant N as Next.js admin route
  participant G as requireAdmin()
  participant P as Postgres (RLS)
  participant C as Next.js cache
  participant V as Public visitor

  A->>N: Submit content form
  N->>G: Verify session + role = admin
  G->>P: Read profiles role for auth.uid()
  P-->>G: role = 'admin'
  N->>P: INSERT / UPDATE (RLS: is_admin() required)
  P-->>N: row written
  N->>C: revalidatePath() / revalidateTag()
  N-->>A: Success
  V->>N: Request public page
  N->>P: SELECT published rows (RLS: public read)
  P-->>N: Active rows inside their window
  N-->>V: Rendered HTML
```

Every piece of CMS content carries an `is_active` flag and optional `starts_at` / `expires_at` columns. The public read policy only returns rows that are active _and_ inside their window, so scheduling is enforced in the database rather than in the UI.

## Authentication and authorisation

- **Supabase Auth only.** No passwords or password hashes live in application tables. Sessions are cookie-based, managed through `@supabase/ssr`.
- **Roles live in `public.profiles`** — one row per auth user, created by a trigger on signup, defaulting to `viewer`. Only `admin` may use the CMS.
- **Authorisation is enforced twice, independently:**
  1. `requireAdmin()` on the server, before an admin route or action runs.
  2. Postgres RLS, which requires `public.is_admin()` for every write.
     Hiding a route is not treated as protection.
- **Audit trail.** Admin logins and content mutations are recorded in dedicated audit tables and surfaced on the dashboard.

## Supabase access layer

All database access goes through `src/lib/supabase/`:

| Module          | Runs on | Key          | Purpose                                                         |
| --------------- | ------- | ------------ | --------------------------------------------------------------- |
| `client.ts`     | browser | anon         | Client components that need RLS-scoped reads                    |
| `server.ts`     | server  | anon         | Server components and actions, with the caller's cookie session |
| `public.ts`     | server  | anon         | Cached public reads (fetch revalidation + cache tags)           |
| `admin.ts`      | server  | service role | Server-only privileged operations (storage writes, admin tasks) |
| `middleware.ts` | edge    | anon         | Session refresh on navigation                                   |

`admin.ts` is marked `server-only`, and `getSupabaseServiceRoleKey()` throws if it is ever called in a browser context. The service-role key is never bundled, never prefixed with `NEXT_PUBLIC_`, and never read in a client component.

## Feature modules

Each feature under `src/features/<name>/` owns its own slice:

```text
src/features/<name>/
  actions.ts      server actions (mutations) — "use server"
  queries.ts      data reads
  schema.ts       Zod schemas for input validation
  types.ts        domain types
  config.ts       feature constants
  components/     feature UI
```

Routes stay thin: they compose feature components and call feature queries. This keeps a module readable on its own and makes it possible to remove a feature without hunting for scattered pieces.

Cross-cutting concerns live in `src/lib/` (ai, auth, cms, media, pdf, security, seo, supabase) and organisation-specific values live in `src/config/` (env access, site/organisation data, navigation).

## Database

- Schema, RLS policies and storage buckets are defined as **ordered, idempotent SQL migrations** in `supabase/migrations/`. Nothing depends on dashboard clicks.
- Storage buckets: `banners`, `programs`, `popup` — public read, admin-only write.
- Migrations are safe to re-run, so a fresh environment can be brought up with `npx supabase db push` (or by running the files in order).

## Failure behaviour

The platform is designed to degrade rather than break:

- Supabase environment is validated lazily, so the app builds and runs before a project is configured.
- Homepage banners and programs fall back to in-repo reference content when the CMS is unreachable or empty.
- Email is best-effort: submissions are persisted first, and a missing Resend key means no notification rather than a lost record.
- The assistant answers with a CMS-sourced fallback message when no provider key is set.
