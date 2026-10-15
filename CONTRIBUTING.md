# Contributing to MASOM

Thanks for taking a look. This document covers how to get the project running, what a good pull request looks like, and the handful of areas that need extra care.

If anything here is unclear or wrong, that is itself a bug — open an issue or fix the doc in your PR.

---

## Getting set up

1. **Fork** the repository on GitHub, then clone your fork:

   ```bash
   git clone https://github.com/<your-username>/masonredesign.git
   cd masonredesign
   npm install
   ```

2. **Create a branch** off `main`. Short and descriptive:

   ```bash
   git checkout -b fix/announcement-expiry-validation
   ```

3. **Configure the environment.** Copy the template and fill in your own values:

   ```bash
   cp .env.example .env.local
   ```

   `.env.local` is git-ignored. Never commit it. If you don't have a Supabase project, you can still work on the public site — environment is validated lazily and the homepage serves its built-in fallback content.

4. **Run the dev server** at <http://localhost:3000>:

   ```bash
   npm run dev
   ```

5. For database work, apply the migrations in `supabase/migrations/` to your own Supabase project — see [`supabase/README.md`](supabase/README.md).

## Before you open a pull request

Run all of these and make sure they pass:

```bash
npm run typecheck
npm run lint
npm run build
```

CI runs the same checks on every push and pull request. A PR that fails them will not be reviewed until it is green.

## Coding style

- **TypeScript strict is not negotiable.** The project compiles with `strict: true`, and ESLint enforces `@typescript-eslint/no-explicit-any` as an **error**. If you reach for `any`, model the type instead.
- **Type-only imports are enforced** (`consistent-type-imports` with separate type imports). Use `import type { Foo } from "..."`.
- **Prettier is enforced** (`.prettierrc.json`) with `printWidth: 90`, double quotes, semicolons and the Tailwind class-sorting plugin. The whole tree is formatted and `npm run format:check` runs in CI, so run `npm run format` before pushing — don't hand-format.
- **Use the design tokens, not raw colours.** `bg-primary`, `text-muted-foreground`, `border-border` — the semantic tokens live in `src/app/globals.css`. Raw hex values belong in the token definitions, not in components.
- **Follow the feature-module layout.** A feature owns its `components/`, `actions.ts`, `queries.ts`, `schema.ts` and `types.ts` under `src/features/<feature>/`. Put new code where a reader would look for it.
- **Server code stays server-side.** `"use server"` for server actions, `import "server-only"` for modules that must never reach the browser. Anything reading a service-role key or a server secret belongs there.
- **Validate input with Zod at the boundary.** Client-side validation is a courtesy; the server action re-validates.

## Keep pull requests focused

One logical change per PR. A bug fix and a refactor of an unrelated file belong in two PRs — it makes review possible and reverts safe. If a change is large, explain the shape of it in the description before the diff does.

Small, well-described PRs get merged quickly. Large, mixed ones sit.

## Never commit secrets

- Real values go in `.env.local` (ignored) or your deployment platform's environment settings — **never** in tracked files.
- `.env.example` documents variable **names** with empty values and comments. If you add a variable, add it there with no value.
- `SUPABASE_SERVICE_ROLE_KEY` bypasses row-level security and is server-only. It must never be prefixed with `NEXT_PUBLIC_`, imported into a client component, logged, or included in a screenshot.
- If you commit a secret by accident, treat it as compromised: rotate it first, then clean up. Tell the maintainers (see [SECURITY.md](SECURITY.md)) — do not just delete the file and hope.

## Accessibility expectations

The public site is meant to be usable by everyone. Please:

- Use semantic HTML and label every control (`<label>`, `aria-label`, or visible text).
- Keep keyboard navigation working — new interactive elements must be reachable and operable with the keyboard, with a visible focus state.
- Provide meaningful `alt` text for content images; use empty `alt` for decorative ones.
- Don't rely on colour alone to convey state.
- Preserve the existing skip link, heading order and landmark structure.
- Test with keyboard-only navigation and at a zoomed text size before opening the PR.

## Security-sensitive changes

Anything touching authentication, authorisation, session handling, input validation, file uploads, rate limiting, or the assistant's tool layer needs extra review. Call it out explicitly in the PR description so it isn't merged casually, and keep the diff as small as the change allows.

## Supabase, migrations and RLS

- **Schema changes go in a new migration file** in `supabase/migrations/`, named with the existing timestamp convention (`YYYYMMDDHHMMSS_description.sql`). Never edit an already-applied migration.
- **Migrations must be idempotent** — `create ... if not exists`, `create or replace`, `drop policy if exists` before `create policy`, `on conflict do nothing`. Re-running them must be safe.
- **RLS changes are security changes.** If you touch a policy, state in the PR which role gains or loses access and why. A policy that broadens public read or write access will be scrutinised.
- **The service-role key is not a substitute for RLS.** Prefer a policy that models the rule over a server path that bypasses it.
- Storage policy changes must stay consistent across the `banners`, `programs` and `popup` buckets.
- Document any new table, policy or bucket in `supabase/README.md`.

## Reporting bugs and requesting features

Use the issue templates:

- [Bug report](.github/ISSUE_TEMPLATE/bug_report.yml)
- [Feature request](.github/ISSUE_TEMPLATE/feature_request.yml)

For anything security-related, **do not open a public issue** — follow [SECURITY.md](SECURITY.md).

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE) that covers this repository. Note that the organization's trademarks, logos, photographs and third-party content are not covered by that license.
