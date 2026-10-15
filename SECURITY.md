# Security Policy

## Reporting a vulnerability

**Please do not open a public GitHub issue for a security vulnerability.**

Use GitHub's private reporting flow instead: go to the repository's **Security** tab and choose **Report a vulnerability**. That opens a private channel visible only to the maintainers.

If private reporting is unavailable to you, contact the maintainers privately through the repository owner's publicly listed contact channel on GitHub, and state clearly that the report is security-related. Please do not include exploit details in any public thread.

### What to include

A useful report lets us reproduce the problem:

- A description of the vulnerability and the impact you believe it has
- The affected route, component, migration or policy
- Step-by-step reproduction, with the exact requests or inputs used
- Any proof-of-concept you have (sanitised — see below)
- Your assessment of severity, and whether the issue is already public

**Never include real credentials, tokens, or personal data belonging to others in a report.** Redact service-role keys, anon keys, session cookies, email addresses and personal information. If a secret is central to the finding, describe its location and type rather than pasting the value.

### What to expect

- We aim to acknowledge a report within a few days.
- We will confirm whether we can reproduce it, and keep you updated while we work on a fix.
- We will credit you in the fix's release notes if you would like — tell us how you want to be named, or ask to stay anonymous.
- Please give us a reasonable window to ship a fix before publishing details.

There is no bug bounty program. This is a volunteer-maintained community project, and we will be honest with you about what we can do.

## Supported versions

This project is maintained on the `main` branch, which is also what is deployed to production. Security fixes land on `main` and are deployed from there.

There are no maintained release branches or backports. If you are running a fork, keep it current with `main`.

## Secrets and configuration

The following apply to this repository and to any deployment of it.

### Secrets must never be committed

- Real environment values live in `.env.local` (git-ignored) or in the deployment platform's encrypted environment settings. `.env.example` contains variable names and comments only.
- Do not commit database dumps, SQL backups, exported CSVs, debug output, shell history or screenshots that contain credentials, tokens, or personal data.
- If a secret is committed by accident, **rotate it first** and then remove it. Deleting the file does not remove it from Git history, and a pushed secret must be treated as compromised.

### `SUPABASE_SERVICE_ROLE_KEY` is server-only

The service-role key bypasses row-level security entirely. It must never be:

- prefixed with `NEXT_PUBLIC_` (that would ship it to the browser),
- imported into a client component or any module reachable from the client bundle,
- logged, echoed in an error message, or included in a screenshot or issue report.

The codebase enforces this: `getSupabaseServiceRoleKey()` throws if it is called in a browser context, and the admin client lives in a `server-only` module. Server-only secrets such as `RESEND_API_KEY`, `YOUTUBE_API_KEY` and `OPENROUTER_API_KEY` follow the same rule.

### Row-level security is the access boundary

Public reads and admin writes are enforced by Postgres RLS, not by route hiding. Authentication without a matching `is_admin()` policy is not authorisation. If you are reviewing or changing a policy, treat it as a security change and follow the migration rules in [CONTRIBUTING.md](CONTRIBUTING.md).

### If you are self-hosting

You are responsible for your own environment variables, your own Supabase project, and your own storage bucket policies. Rotate any key that has ever been exposed, disable public sign-ups if your admin panel is admin-only, and keep dependencies current.

## Scope

In scope: the application code in this repository, its SQL migrations and RLS policies, its authentication and authorisation flow, its server actions and API routes, and the handling of user input and uploaded files.

Out of scope: vulnerabilities in third-party services (Supabase, Vercel, Cloudflare, Resend, YouTube, OpenRouter) — report those to the respective provider. Also out of scope: findings that require a compromised administrator account, and reports produced solely by automated scanners without a demonstrated impact.
