# Summary

<!-- What does this PR change, and why? Link the issue it closes, if any. -->

Closes #

## Type of change

<!-- Tick all that apply. -->

- [ ] Bug fix (non-breaking change that fixes an issue)
- [ ] New feature (non-breaking change that adds functionality)
- [ ] Breaking change (fix or feature that changes existing behaviour)
- [ ] Refactor (no functional change)
- [ ] Documentation
- [ ] Tooling / CI / dependencies

## How was this tested?

<!--
Describe how you verified the change: the routes or admin screens you exercised,
the content states you tried (draft, scheduled, expired), the viewports and
browsers you checked. Paste relevant output if it helps.
-->

## Screenshots

<!--
For UI changes, before/after screenshots of the public site are very welcome.
Do NOT attach admin screenshots containing real email addresses, usernames,
internal IDs, unpublished content, or any credential.
-->

## Migration notes

<!--
If this PR touches Supabase, list the migration files added/changed and what they
do. State explicitly whether any RLS policy changes which role can read or write,
and why. Write "None" if the PR does not touch the database.
-->

None.

## Checklist

- [ ] `npm run typecheck` passes
- [ ] `npm run lint` passes
- [ ] `npm run format:check` passes
- [ ] `npm run build` passes
- [ ] No secrets, credentials, tokens, `.env.local` values, database dumps, or personal data are included in this PR
- [ ] No `NEXT_PUBLIC_`-prefixed or client-imported use of server-only variables (especially `SUPABASE_SERVICE_ROLE_KEY`)
- [ ] Accessibility considered: semantic markup, labelled controls, keyboard operable, visible focus, meaningful `alt` text
- [ ] Documentation updated where behaviour changed (README, `supabase/README.md`, `docs/`)
- [ ] PR is scoped to one logical change
