# Flight Deck setup

Complete this against a **disposable test Supabase project first**. Keep the existing Vercel production deployment unchanged while testing. No billing or paid add-on is needed for the implementation; stay within the services' free-plan limits.

## 1. Create a Supabase project

1. Sign in at https://supabase.com/dashboard and create a project in your chosen organization using its free plan. Choose a region near your users.
2. Store the database password in a password manager. The website does not need that password or a direct PostgreSQL connection string.
3. From the project's API/Connect settings, obtain the **Project URL** and **publishable key**. They populate `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`.
4. Do not use a secret/service-role key. This application deliberately operates with the signed-in user's permissions.

## 2. Apply the database migrations

In Supabase **SQL Editor**, run these files in order, one complete file at a time:

1. `supabase/migrations/001_schema.sql`
2. `supabase/migrations/002_operations.sql`
3. `supabase/migrations/003_visual_questions.sql`
4. `supabase/migrations/004_question_validation.sql`

On an existing Flight Deck database, apply only the missing migrations in order. Private image storage and its policies are described in [Visual question papers](VISUAL_QUESTIONS.md).

Each migration runs in a transaction. Apply each once; do not repeatedly paste it after success. Record the migration application in your project change log. On an existing project, inspect for conflicting table/function names before applying. These are additive migrations for Flight Deck's new relational schema, not a conversion of another application's tables.

The first migration creates `profiles`, `question_papers`, `questions`, `exam_attempts`, `attempt_answers`, `imported_records`, and `rate_windows`, plus indexes, constraints and a new-user profile trigger. The second creates the ownership-checking RPC operations.

## 3. Verify RLS and privileges

The migrations enable RLS and restrict grants. Do not disable RLS to troubleshoot the frontend. In the Table Editor, confirm RLS is enabled on all eight tables. Clients can read only their own records and can mutate them only through the allowed RPC functions. Private helper functions and rate-limit tables have no client execution/read permissions.

On your disposable project, run **the whole** `supabase/tests/security.sql` script in SQL Editor. It inserts test identities in a transaction, changes to authenticated/anonymous roles, checks cross-account reads and writes, tests scoring/idempotency/snapshots, and rolls back. A failed assertion is a release blocker. Do not execute only fragments or remove the rollback. These checks have not been executed against a real Supabase project in this workspace session.

Official references: [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [database functions and privileges](https://supabase.com/docs/guides/database/functions).

## 4. Create a Google Cloud OAuth application

1. Open https://console.cloud.google.com/ and create/select a project. Do not enable billing or unrelated APIs.
2. Open **Google Auth Platform**. Configure **Branding** with Flight Deck, your support email and developer contact. Once the reviewed policy is live, enter `https://flight-deck-node.vercel.app/` as the homepage and `https://flight-deck-node.vercel.app/privacy` as the privacy policy. Open both URLs while signed out and follow Google's domain and branding verification prompts. [Google branding requirements](https://developers.google.com/identity/protocols/oauth2/production-readiness/brand-verification)
3. Under **Audience**, use **External** for a public application. During testing, keep Testing status and add your Google account plus a second account as test users. A Testing application is not open to every Google account; publish it after the acceptance checks and satisfy any Google verification requirements.
4. Under **Data Access**, request only `openid`, `userinfo.email`, and `userinfo.profile`. Do not add Gmail, Drive, calendar or other API scopes.
5. Under **Clients**, create an OAuth client with type **Web application**. Keep its client secret private.

Google's configuration and verification requirements are separate from application code. Official references: [Supabase Google provider setup](https://supabase.com/docs/guides/auth/social-sign-in/auth-google), [Google web-server OAuth](https://developers.google.com/identity/protocols/oauth2/web-server).

## 5. Configure the two different redirect layers

Google redirects to **Supabase**. Supabase then redirects to **Flight Deck**. Do not interchange the two callback URLs.

| Setting | Value |
| --- | --- |
| Google client → Authorized JavaScript origins | `https://flight-deck-node.vercel.app` and `http://localhost:3000` for local testing |
| Google client → Authorized redirect URIs | `https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback` — copy the exact callback from Supabase's Google provider panel |
| Supabase Auth → URL Configuration → Site URL | `https://flight-deck-node.vercel.app` |
| Supabase Auth → Additional Redirect URLs | `https://flight-deck-node.vercel.app/auth/callback`, `http://localhost:3000/auth/callback`, and `http://127.0.0.1:3000/auth/callback` if using that local origin |

For a preview, add its **exact** `https://approved-preview.vercel.app/auth/callback` URL to Supabase and its origin to `ALLOWED_APP_ORIGINS`. Never allow every `*.vercel.app` site. You may instead set the preview's `APP_URL` to that exact preview origin. A changed port needs its own callback approval. See [Supabase redirect URL documentation](https://supabase.com/docs/guides/auth/redirect-urls).

## 6. Enable Google in Supabase

1. In Supabase **Authentication → Sign In / Providers → Google**, enable Google.
2. Enter the Google OAuth client ID and client secret into that provider settings panel, then save.
3. Ensure new user sign-ups are allowed if the site is intended for anyone. Disable unused providers such as Email/password if you want a Google-only project.
4. Keep refresh-token rotation enabled. The server uses the documented Auth REST PKCE exchange and Supabase user validation. It does not implement a replacement identity provider.

Do not put the Google client secret, database password or a Supabase service-role key in JavaScript, Git, chat messages or `.env.example`.

## 7. Set local environment values

```powershell
cd C:\Users\shaik\Downloads\FlightDeck-Node\FlightDeck-Node
if (!(Test-Path -LiteralPath .env)) { Copy-Item .env.example .env }
```

Edit only your ignored local `.env`:

```dotenv
SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
SUPABASE_PUBLISHABLE_KEY=YOUR_PROJECT_PUBLISHABLE_KEY
APP_URL=http://localhost:3000
ALLOWED_APP_ORIGINS=http://127.0.0.1:3000
HOST=127.0.0.1
PORT=3000
```

There is no shared application password. `APP_PASSWORD` and Turso settings are obsolete and are not read by active routes. HTTPS production sessions use Secure, HTTP-only, host-only cookies. Local HTTP development uses HTTP-only cookies on localhost. Session tokens are never placed in localStorage or frontend response JSON.

## 8. Install, run and test locally

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run build
npm.cmd start
```

Open http://localhost:3000. Keep the terminal open; stop with Ctrl+C. Use `npm.cmd` in PowerShell; no execution-policy change is required. Dependencies are two small D3 plotting packages and the development-only `ws` browser-test transport. Prestart/build copy pinned chart bundles and license notices into ignored `public/vendor/`.

For browser automation from a normal Windows terminal:

```powershell
npm.cmd run test:browser
```

Set `BROWSER_PATH` to your Chrome/Edge executable if needed. This session's restricted environment could not run Edge's GPU process, so no browser scenario is reported as passed. The browser suite uses a test-only Supabase HTTP double; Google provider and real database checks still require the test project.

## 9. Verify real Google login and account privacy

1. Open the local landing page in a normal window. Continue with Google as User A. Check your name/email/photo where Google supplies them.
2. Upload a small CSV. Reload and confirm it remains in My Question Papers.
3. Complete an exam and check its score/answer review. Log in as A in another browser/device and confirm the same records.
4. Use an incognito window as User B. It must have an empty private library/history. Using A's known paper or attempt ID in B's API request must return denial/not-found. Also run the real SQL security script described above.
5. Log out. Confirm no private content remains, including when navigating back. Sign in as B and confirm no A recovery cache is shown.
6. Start an exam, select/flag answers, wait for Saved, refresh and Resume. Verify answers, option order and the original deadline. Let another attempt expire and check it submits once.
7. Simulate a temporary network loss. Check the recovery queue, retry, and ensure there are no duplicate papers/attempts. Changes not accepted before the original deadline must not alter authoritative scores.
8. Check desktop and 412 px mobile layouts; the question palette belongs below the examination content. Test a real phone as well.

See TESTING.md for the complete status matrix. Do not treat test-double success as live provider/database verification.

## 10. Configure a Vercel preview

Keep production at its current deployment. Use a feature-branch preview only after review. In the project's Preview environment configure:

```dotenv
SUPABASE_URL=https://YOUR_TEST_PROJECT_REF.supabase.co
SUPABASE_PUBLISHABLE_KEY=YOUR_TEST_PROJECT_PUBLISHABLE_KEY
APP_URL=https://YOUR_APPROVED_PREVIEW.vercel.app
ALLOWED_APP_ORIGINS=
```

Approve that preview callback in Supabase. Use Framework **Other**, project root containing `package.json`, Node **22.x**, Build Command from `vercel.json` (`npm run build`), and no Output Directory override. Vercel creates the Node function from `api/index.js`; `npm start` is for local use, not the Vercel build command.

## 11. Configure production only after approval

Apply the tested migrations to the selected production Supabase project; enable Google with the production URLs above. Set Production environment variables to that project's URL/key and:

```dotenv
APP_URL=https://flight-deck-node.vercel.app
ALLOWED_APP_ORIGINS=
```

Use exact approved preview origins only if you deliberately allow them against production data. Prefer the separate test project. Redeploying is needed after changing Vercel environment values. Never expose a service-role key. No persistent local disk, SQLite file or filesystem write is required by the deployed application.

Follow DEPLOYMENT.md for approval, promotion, smoke tests and rollback. The upgrade has not been pushed or deployed by this session.
