# Verification record

## Executed in this workspace

Runtime: Node.js v22.12.0 on Windows. Commands were run inside the existing project directory.

| Check | Actual result |
| --- | --- |
| Dependency installation | Completed using the available package cache; D3 plotting packages and the development-only ws transport installed |
| `npm.cmd test` | **19 passed, 0 failed, 1 explicitly skipped** real PostgreSQL execution check |
| `npm.cmd run build` | JavaScript syntax, generated chart bundles, required assets, public HTML, Vercel manifest and migration presence checks passed |
| `npm.cmd run test:browser` / its direct Node entry | Attempted; blocked before rendering by Edge GPU process failures, exit `-1073741790`, access-denied registry/device failures, and debugging socket closure |
| Real Google OAuth | Not executed: no configured/connected Supabase/Google project |
| Real PostgreSQL migrations/RLS/scoring | SQL files prepared; not executed because no PostgreSQL server or connected test Supabase project is available |
| Production deployment | Not changed; no push/promotion performed |

The API suite deliberately injects a Supabase HTTP test double from `tests/fixture.js`. It tests the real Node router, cookie/session handling, CSRF, request validation, token propagation, identity boundaries and frontend-compatible response contracts. Its simulated storage/scoring model **is not evidence that PostgreSQL functions or RLS executed successfully**.

The migration-contract test checks the presence of RLS/grants/deadline rules. It is a static contract check, not a database execution test. Live database acceptance requires `supabase/tests/security.sql` plus actual authenticated requests.

## Twelve requested acceptance scenarios

| # | Scenario | Covered locally | Still required before production approval |
| --- | --- | --- | --- |
| 1 | New user signs in with Google | PKCE redirect/exchange and HTTP-only cookie contract | Real Google consent, callback, profile creation |
| 2 | Existing user retrieves papers | Authenticated API retrieval with test double | Retrieval after a real Google session |
| 3 | A and B have separate papers/history | Verified-token routing and account separation in API model | Execute real RLS script and test two actual accounts |
| 4 | B requests A's known IDs | API denies known foreign IDs in model | Real REST/RPC denial against migrated PostgreSQL |
| 5 | Submit exam and save correct score | Snapshot/scoring/retry API contract | Execute PostgreSQL scoring and inspect actual saved rows |
| 6 | Refresh preserves progress/deadline | Recovery queue and resume API contracts | Actual browser refresh/resume; browser automation is prepared but blocked here |
| 7 | Same account on another device | Two independent clients retrieve the same account data in model | Actual phone/laptop Google sessions |
| 8 | Logout clears private information | Cookie expiration and subsequent API denial | Browser DOM/back navigation/cache and cross-tab logout check |
| 9 | Timer expires without duplicate result | Deadline/retry API contract | Browser countdown plus real PostgreSQL deadline enforcement |
| 10 | Desktop/mobile layouts | Responsive styles implemented; no visual test counted as passed | Run browser suite and test a real phone/tablet |
| 11 | Anonymous private-data request | Real Node API returns 401, without Basic Authentication | Real Supabase anonymous table/RPC permission checks |
| 12 | Existing CSV imports | Existing 30-question sample/template and malformed/quoted CSV tests passed | Optional manual upload of the user's own files |

Additional runnable checks cover XSS escaping, invalid/duplicate questions, upload limits, user-specific outbox cleanup, cross-origin writes, approved-origin enforcement, session renewal, account-specific legacy import retries, historical snapshot retention and fixed deadlines across start retries.

## Run the tests

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run build
npm.cmd run test:browser
```

The normal test suite intentionally does not launch a browser; browser checks are a separate explicit command with a real installed Chromium-family browser. This separation does not turn the blocked browser run into a pass.

If Edge is elsewhere:

```powershell
$env:BROWSER_PATH='C:\path\to\chrome.exe'
npm.cmd run test:browser
```

The browser script uses a separate ignored profile, authenticated test fixtures, real page events and 1366 px/412 px viewports. It covers CSV upload, exam controls, refresh/resume, offline recovery, results, analytics, logout, another account, and deadline submission. Successful runs save screenshots under `.test-artifacts/`. Do not disable browser security protections to make a restricted execution environment pass; run it from a normal terminal instead.

## Execute actual database checks

In a disposable Supabase project, apply the two migrations, then run **all** of `supabase/tests/security.sql` in SQL Editor. It tests owner/foreign/anonymous reads, forbidden direct mutations, private helper permissions, RPC ownership, idempotent submission, scoring and history surviving paper deletion. The script rolls back its test identities and records. Treat any SQL syntax error or assertion failure as blocking; fix and rerun before approving deployment.

Finally carry out SETUP.md's real Google/two-account/device checks. Record the Supabase project, migration versions, preview commit and outcomes in the release review. Never put account tokens or private credentials in a committed test report.
