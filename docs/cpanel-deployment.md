# MASOM deployment on cPanel

The standalone build runs under cPanel Application Manager with Node.js 22 and
Passenger. MASOM uses the existing hosted Supabase project through HTTPS for
Postgres, Auth and Storage.

## Local verification

Use Node.js 22.23.4 and a clean checkout. Run `npm ci`, then set
`CPANEL_BUILD=1`, `SUPABASE_URL=http://127.0.0.1:54321`, and
`SUPABASE_ANON_KEY=cpanel-build-placeholder` for `npm run build`. Next.js 15
uses webpack for this command. The build uses placeholder Supabase settings,
and the standalone server reads its actual Supabase settings when it starts.

The workflow in `.github/workflows/cpanel-release.yml` shows the packaging
steps. It includes `public` and `.next/static`, embeds the Git SHA and checks
the archive for environment files and backups. `deploy/cpanel-smoke.mjs` takes
the staged application directory and uses a local Supabase fixture to check
the homepage, events page, login flow and image optimizer. The Linux workflow
runs the same checks on AlmaLinux 8.10 with GLIBC 2.28 and an 8 GiB virtual
memory limit.

## First deployment

1. For public release downloads, set the new GitHub repository variable
   `CPANEL_PUBLISH_RELEASES=true`. Push the verified `codex/cpanel-deploy`
   branch and wait for **Build cPanel release** for the exact commit.
2. Choose a staging hostname with HTTPS in cPanel. In **Git Version Control**,
   clone the new repository into an account-owned directory such as
   `repositories/masom`. In cPanel Terminal, switch the clone to the deployment
   branch with `git fetch origin` and
   `git switch --track origin/codex/cpanel-deploy`.
3. The deploy hook reads the GitHub repository from the clone's `origin`. For a
   private repository, copy
   the workflow's verified Linux archive and its checksum into an account-only
   directory. Run the deploy script from the cPanel checkout with the absolute
   application root, `-`, and the absolute archive directory as its three
   arguments. Configure a private download source before using the two-click
   workflow with a private repository.
4. In **Git Version Control → Manage → Pull or Deploy**, choose **Update from
   Remote**, verify the HEAD SHA against the completed workflow, and choose
   **Deploy HEAD Commit**. The hook checks the archive and Git SHA, stages it
   under `$HOME/masom-app`, selects it, and signals Passenger. A private manual
   archive deployment performs the same stages.
5. In **Application Manager**, register `masom-app` on the chosen domain with
   base URL `/` and environment `Production`. Set
   `NODE_OPTIONS=--disable-wasm-trap-handler`, `SUPABASE_URL`,
   `SUPABASE_ANON_KEY` for the intended environment. Set `MASOM_APP_ORIGIN` to
   the public origin (for example `https://dev.masom.com`) for admin redirects.
   Set `MASOM_STAGING=1` for HTTPS redirects, a noindex header and sign-out
   scoped to that browser's staging session. Set `MASOM_READ_ONLY=1` to block
   CMS and public form writes, or set it to `0` for an authorized writable
   staging site. Configure `SUPABASE_SERVICE_ROLE_KEY` for public forms that
   need it. Copy the applicable YouTube, Resend and AI variables
   from `.env.example` into Application Manager. The application root and Git
   checkout belong outside the public document root.
6. On staging, verify HTTPS, the homepage, events, CSS and images, then verify
   the admin guest redirect and sign-in. Use a separate Supabase project with
   test records for CMS write checks. Confirm the site works on Apache
   and Passenger before pointing the
   public domain to the VPS.

For routine public-repository updates, publish a release for the commit, then
use **Update from Remote → Deploy HEAD Commit**. To roll back through Git
Version Control, publish a release for a revert commit and deploy it the same
way.
