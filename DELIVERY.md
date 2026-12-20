# Implementation delivery

## Implemented application

The upgrade stays in the original project, using Node.js 22 and browser JavaScript. It includes public landing/practice, Supabase Google PKCE sessions in HTTP-only cookies, per-user APIs, a relational cloud schema and RLS policies, server-side ownership/scoring/deadline operations, a personal dashboard, full CSV paper management, resumable exams, a bottom question palette, result snapshots, D3-based analytics, profile preferences, theme selection, export, confirmed data deletion, toasts/dialogs and explicit review/import of old browser records.

No shared Basic Authentication remains in active routes. Supabase user UUIDs determine ownership; the application never accepts a client-selected owner. Browser records are not automatically attached to a Google account. The original SQLite database is retained separately; optional export reads it without modifying it.

## Files changed or added

| Files | Purpose |
| --- | --- |
| `package.json`, `package-lock.json` | Node 22 scripts, locked dependencies, install/build/test entry points |
| `app.js`, `server.js`, `storage.js` | App entry, local HTTP server, cloud integration export; old shared storage removed from active routes |
| `api/index.js` | Existing default re-export retained and verified for Vercel |
| `lib/supabase.js` | Auth REST transport, OAuth PKCE, HTTP-only cookies, session refresh, logout, approved origins |
| `lib/handler.js` | Public asset allowlist, protected APIs, CSRF/limits/validation, owner-context database calls |
| `public/index.html`, `public/app.js`, `public/site.css`, `public/logo.svg` | Account UI, landing/dashboard/editor/exam/results/analytics/settings/import, responsive styles and original icon |
| `public/core.js` | Shared CSV/paper validation, analytics, escaping, formatting and per-user recovery queue |
| `public/practice.html`, `public/practice.js`, `public/practice-tools.js` | Preserved public browser practice and browser-record export |
| `public/polish.css`, `public/sample.js`, `public/sample.csv`, `public/template.csv` | Existing exam styling/data/templates preserved |
| `scripts/vendor.mjs` | Copies pinned local D3 browser bundles and license notices; no external chart CDN |
| `scripts/check.mjs` | Production source/manifest/asset checks |
| `scripts/export-legacy.mjs` | Optional read-only export of original SQLite records to a reviewable JSON backup |
| `supabase/migrations/001_schema.sql`, `002_operations.sql` | Complete schema, RLS, privileges, profile trigger and transactional owner-checked RPCs |
| `supabase/tests/security.sql` | Transactional real PostgreSQL role/ownership/scoring assertions; must run externally |
| `tests/core.test.js`, `tests/api.test.js`, `tests/migration.test.js`, `tests/fixture.js`, `tests/browser.test.js`, `tests.js` | Runnable unit/API tests, explicit database-test status, browser automation and legacy test entry point |
| `.gitignore`, `.vercelignore`, `.env.example`, `vercel.json` | Secret/data exclusions, environment examples and validated Vercel routing/build |
| `README.md`, `SETUP.md`, `DEPLOYMENT.md`, `TESTING.md`, `DELIVERY.md` | Usage, cloud/provider setup, release/rollback gates, honest verification report and file inventory |

Generated `public/vendor/`, `.cache/`, `.test-artifacts/` and `.backups/` are intentionally ignored. The original source backup is `.backups/before-supabase-upgrade.zip`.

## Installed dependencies

- `d3-shape` 3.2.0 and `d3-path` 3.1.0: locally served chart generation; pinned official npm tarballs and lockfile integrity.
- `ws` 8.21.0, development only: browser debugging transport for the real-browser test harness.

No React, Next.js, password authentication SDK, database password or service-role package was introduced. Supabase is accessed over its official Auth REST and PostgreSQL REST/RPC endpoints using native Node fetch and crypto APIs.

## Configuration and release status

Required: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `APP_URL`. Optional: exact `ALLOWED_APP_ORIGINS`, plus local `HOST` and `PORT`. Google OAuth client ID/secret belong only in Supabase's provider settings. SETUP.md gives exact Google/Supabase redirect layers and step-by-step configuration.

The source, tests and migrations are implemented locally. Runnable checks pass, but real OAuth, PostgreSQL execution/RLS and rendered desktop/mobile verification remain approval gates. Browser automation was attempted and failed before rendering due to this session's Edge GPU/access-denied environment failure. See TESTING.md; no live security or browser test is claimed to have passed.

No Supabase project was created or modified, no billing was enabled, and no feature branch/main push or production replacement was performed. Current Git metadata is read-only in this session; a fresh fetch could not complete. Review fresh remote changes and create a feature branch in a normal terminal before committing this working tree. Follow DEPLOYMENT.md and obtain approval before any push or promotion.

## Operational boundaries

- Cloud data is authoritative for signed-in accounts; browser practice is intentionally a separate local mode.
- A queued submission retries the same server attempt. Its deadline cannot be extended by refreshing. Offline choices received too late cannot be trusted as pre-deadline answers and do not change the official score; the client retains a separate exportable recovery copy.
- Expired closed-tab attempts are settled on the next data access in bounded batches, not by a paid always-on process. A bounded batch may require another refresh if an account has many expired unfinished attempts.
- Concurrent progress revisions reject older state. Use one active examination window; newer cloud state is surfaced if another device has advanced it.
- Google identity deletion is intentionally separate from deleting application data and requires an administrator. No elevated key is embedded in the app to implement it.
- The current analytics use the account's real loaded history and summarize the most recent 20 completions in the trend plots; full history remains available and paginated API reads are supported.
