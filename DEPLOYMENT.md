# Deployment and rollback

## Current release boundary

The working directory contains the upgrade; no commit, push, database migration, paid subscription or production promotion was performed. The existing domain remains **https://flight-deck-node.vercel.app/**.

At inspection, local branch `main` was clean at `27507fd`, two commits behind cached `origin/main` (`bbeed52`, `7b56808`). The cached changes were reviewed and their public/browser-storage behavior carried into the upgrade. A fresh fetch failed because `.git/FETCH_HEAD` is not writable in this session. These cached refs cannot prove the current remote head.

The source backup is `.backups/before-supabase-upgrade.zip`. Original SQLite files remain in `data/` and are excluded from the active application and deployment. New secrets, recovery artifacts, npm cache, generated vendor assets and backups are ignored by Git; `.vercelignore` excludes local data and secrets from CLI uploads as well.

## Validate before creating a preview

1. Review the working tree and the backup. Do not reset, clean or force-checkout it.
2. Run `npm.cmd ci`, `npm.cmd test`, `npm.cmd run build`, and `npm.cmd run test:browser` in a normal local terminal. Resolve any actual application failures.
3. Configure a disposable Supabase project using SETUP.md. Apply migrations 001 through 004 to a new database, or apply the missing migrations in order to an existing Flight Deck test database. Run `supabase/tests/security.sql` as a complete transaction.
4. Complete the hosted acceptance checks in [TESTING.md](TESTING.md#hosted-acceptance). The local browser, PostgreSQL, PostgREST and Vercel packaging checks are recorded there.

## Prepare a review branch

These steps belong in a terminal with normal Git access. They are not authorization to publish; obtain approval first for any push/deployment.

```powershell
git status --short --branch
git diff
git switch -c upgrade/supabase-accounts
git add .
git diff --cached --check
git diff --cached --stat
git commit -m "Add private Supabase accounts and cloud examinations"
git fetch origin
```

Check the **fresh** `origin/main` before integration. The feature branch starts from the inspected local commit; remote changes to the former `app.js`/`public/app.js` may need a deliberate merge on the feature branch. Do not blindly pull/reset over this implementation. Preserve the browser-practice fixes and all newly discovered work when resolving conflicts. Do not push `main`.

Use an authorized preview tied to the disposable Supabase project. Set its Preview-scoped `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` before triggering a deployment. Set `APP_URL` to the exact HTTPS preview origin and allow that origin’s `/auth/callback` in the test Supabase project's redirect list. Confirm the test project reference before signing in or running any database operations.

## Vercel configuration

- Framework Preset: Other.
- Root Directory: this project's root, containing `package.json` and `vercel.json`.
- Node.js: 22.x (`engines.node` pins the Node 22 series, minimum 22.12).
- Install: `npm ci` (or Vercel's lockfile-based default).
- Build: `npm run build`, already configured in `vercel.json`.
- Output Directory: leave its override disabled.
- Function: `api/index.js`, with `public/**` included in the bundle.
- Routes: all application requests go through the public-asset allowlist and protected API handler.
- Environment: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `APP_URL`, and optional exact `ALLOWED_APP_ORIGINS`.

`HOST`/`PORT` are local-server settings. `APP_PASSWORD` and Turso variables can be removed from Vercel after confirming the preview's private APIs and RLS checks pass. No active upgrade route reads them. Never use the old SQLite/Turso deployment for new multi-user records.

## Production approval gate

Before merging/promoting, present: final diff, exact tested commit, passing test/SQL results, browser/device acceptance evidence, OAuth redirect settings and the rollback target. Obtain the user's approval. This session has **not** obtained or assumed that approval.

After approval, use the established repository review/merge flow. Set production Supabase values, verify the production Google/Supabase callbacks, then promote the tested deployment while retaining the existing domain. Smoke-test public landing and `/practice`, Google sign-in, anonymous denial, two accounts' known record IDs, CSV save, exam submission, refresh/resume and logout on https://flight-deck-node.vercel.app/.

## Rollback

1. In Vercel Deployments, promote/rollback to the recorded last working deployment. Keep the existing domain attached to that project.
2. Do not drop the Supabase tables or erase user records. The older browser-practice app will not display new Supabase records; retain them so they return when the upgrade is restored, and export records before a planned extended rollback where possible.
3. Leave the original browser storage keys and SQLite files untouched. Rollback does not require assigning those records to any Google account.
4. For local file restoration, extract the source backup into a **separate temporary review location** and compare it with the working tree. Do not extract over uncommitted work or delete current files blindly.
5. Correct the failing feature on a review branch, repeat the checks, and request approval again before promotion.

There is deliberately no destructive down migration: erasing multi-user records is not an acceptable deployment rollback.
