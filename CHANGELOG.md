# Changelog

Notable changes to this project.

The project is pre-1.0 and has not cut tagged releases yet, so there is no version
history to backfill here. The Git commit log is the authoritative record of what
changed and when. This file starts at the current state and tracks work from here
on.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and
this project intends to follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html)
once it reaches a 1.0 release.

## [Unreleased]

### Added

- Public website: homepage with CMS-driven hero slider, announcements ticker,
  programs section, prayer timings and live next-prayer countdown, YouTube live
  and recent streams, newsletter signup, CMS-controlled popup.
- Public routes: mission, members, MIS, contacts, events schedule, forms, donate,
  Hijri calendar 2026, private program application.
- AI support assistant answering from CMS content through a tool-calling loop,
  with a CMS fallback when no provider key is configured.
- Admin CMS: banners, programs, announcements, calendar (days, Hijri overrides,
  recurring events, prayer timings), contact messages, newsletter subscribers,
  donation intents, site settings.
- Supabase schema, row-level security policies and storage buckets defined as
  ordered, idempotent migrations in `supabase/migrations/`.
- Admin authentication through Supabase Auth with a server-side guard, role-based
  access via `public.profiles`, and login/activity audit tables.
- CSV exports for contact messages and newsletter subscribers; calendar export API.
- Open-source project scaffolding: MIT license, README, contributing guide,
  security policy, code of conduct, issue and pull request templates, CI workflow
  and architecture documentation.
