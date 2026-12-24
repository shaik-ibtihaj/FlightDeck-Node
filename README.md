# Flight Deck

Your Personal Examination Platform. Node.js 22, plain JavaScript, Google sign-in through Supabase Auth, and private PostgreSQL storage on Supabase. Production domain: https://flight-deck-node.vercel.app/.

## Run locally

Use Node **22.12.0 or newer within Node 22**. In Windows PowerShell:

```powershell
cd C:\Users\shaik\Downloads\FlightDeck-Node\FlightDeck-Node
npm.cmd ci
if (!(Test-Path -LiteralPath .env)) { Copy-Item .env.example .env }
# Fill in .env using your Supabase project settings. Never commit .env.
npm.cmd test
npm.cmd run build
npm.cmd start
```

Open http://localhost:3000. On macOS/Linux use `npm` in place of `npm.cmd`. `npm.cmd` avoids Windows PowerShell execution-policy issues. Node loads `.env` without another dependency.

If port 3000 is occupied, use a matching origin and port:

```powershell
$env:PORT='3002'
$env:APP_URL='http://localhost:3002'
npm.cmd start
```

Approve `http://localhost:3002/auth/callback` in Supabase before using Google sign-in there. Without Supabase settings, the landing page and **public browser practice** at `/practice` remain usable. Private accounts never fall back to shared storage or a shared password.

## Accounts and examinations

- Google OAuth PKCE uses Supabase's documented Auth REST endpoints. The Node server stores access and refresh tokens in HTTP-only cookies, validates the user through Supabase, and forwards that user's token to PostgreSQL REST/RPC endpoints. No service-role key is required.
- Every private record belongs to a Supabase UUID. RLS protects every private table. Mutations are restricted to SQL functions that verify ownership and enforce database validation and scoring.
- The dashboard shows real personal statistics, saved papers, resumable attempts and recent results. D3 generates accessible SVG score/accuracy trends; tables show subjects, practice frequency and time analysis.
- Upload a text CSV or a ZIP containing a CSV and private PNG, JPEG or WebP diagrams. Prompts and options can combine text and images. The original CSV columns and optional explanation are supported. [Visual upload formats, limits and Supabase configuration](VISUAL_QUESTIONS.md). Limits: 1 MB CSV, 500 questions, 1–1440 minutes. Preview and edit questions before saving. Papers can be renamed, duplicated, searched, filtered or deleted.
- Exams use one question at a time, shuffled options/questions, automatic advance, previous/next, skip, clear, review flags and a bottom navigation palette. The database stores the original snapshot, start time and fixed deadline.
- Answers autosave after changes. User-specific recovery queues survive refresh and temporary disconnection. Retry uses stable paper/attempt IDs and progress revisions. Logout clears private UI state, hidden dialogs and that user's recovery cache; it warns before discarding unsynced work.
- Completed results are scored in PostgreSQL from the stored snapshot. Edits/deletions to source papers do not rewrite historical results. Once the deadline has passed, only previously accepted cloud answers count. Later unsynced choices remain available as a separate local export rather than being silently discarded.
- Eligible attempts can be resumed through the dashboard/history. Expired attempts are finalized on access; history also settles expired attempts in bounded batches. No paid background scheduler is needed.
- Profile settings include Google identity details, preferred marks/duration, light/dark appearance, JSON data export and confirmed deletion of personal application data. Google accounts are unaffected. Removing the Supabase Auth identity itself is an administrator action.

## Existing records

The recent public-access/browser-storage fixes from cached `origin/main` (`bbeed52`, `7b56808`) are preserved in `/practice`, `practice.js`, public static routes and the explicit import workflow. Browser practice uses the original `flightdeck:v1:` keys and never mixes with authenticated records.

Sign in, open **Profile and Settings → Review and import browser records**, review the question/answer previews, select records and confirm which account will receive them. Repeated imports are deduplicated per account. Originals stay untouched. Records stored under another domain/browser must first be exported from that original site's browser practice screen, then loaded as a JSON backup in the import screen.

The original `data/flight.sqlite` is preserved and has no active web route. To export it locally without modifying it:

```powershell
node --experimental-sqlite scripts/export-legacy.mjs
```

This writes an ignored `.backups/legacy-browser-records.json`. Review it before explicitly importing it. It does not assign records to an account.

## Setup, deployment and tests

- [SETUP.md](SETUP.md): Supabase migrations, Google Cloud configuration, exact callback URLs and local/Vercel environment values.
- [DEPLOYMENT.md](DEPLOYMENT.md): preview-first release, validation gates and rollback.
- [TESTING.md](TESTING.md): what was executed, what remains blocked, and the twelve acceptance scenarios.
- [DELIVERY.md](DELIVERY.md): file inventory, installed dependencies and implementation boundaries.

```powershell
npm.cmd test
npm.cmd run build
npm.cmd run test:browser
```

The default suite covers pure logic, HTTP API behavior against a clearly labelled Supabase test double, and migration contracts. It also executes all migrations, ownership checks and image snapshot tests in a disposable embedded PostgreSQL database. Hosted Google sign-in and Supabase integration require a configured test project. Run `supabase/tests/security.sql` there to check its deployed grants and policies. Browser tests use an installed Chromium-family browser; set `BROWSER_PATH` if Edge is not at the default Windows location. See TESTING.md for this session's actual results.

All application modules and chart bundles are served from this origin. There is no React/Next migration, external chart CDN, persistent SQLite dependency on Vercel, Basic Authentication prompt, or paid service subscription.
