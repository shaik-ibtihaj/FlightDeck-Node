# Flight Deck 2 • personal mock exams

## Run on your laptop

Install Node.js 22.12.0 or newer in the Node 22 series, with npm. Open a terminal in the folder containing package.json.

On Windows PowerShell, run:

```powershell
node --version
npm.cmd test
npm.cmd start
```

On macOS, Linux, or Windows Command Prompt, use `npm test` and `npm start`.

Visit http://127.0.0.1:3000 in your browser. Keep the terminal open while practising. Stop with Ctrl+C. No package downloads, `npm install`, or build step are required. Tests use a temporary database and do not change your saved papers or attempts.

The start command includes `--experimental-sqlite`, which Node 22.12 needs for its built-in database. Node may print an experimental SQLite warning; this is expected. See the [Node 22.12 SQLite documentation](https://nodejs.org/download/release/v22.12.0/docs/api/sqlite.html). If starting Node directly, use `node --experimental-sqlite server.js`. The `.nvmrc` file selects Node 22 for version managers that support it.

If PowerShell says `npm.ps1` cannot be loaded, use `npm.cmd` as above. No execution policy change is needed. If port 3000 is already in use, run `$env:PORT='3001'; npm.cmd start` in PowerShell, then open http://127.0.0.1:3001.

## Practise

- Take Exam starts with the latest saved paper or the 30-question sample. Start exam begins the countdown. Selecting an option advances immediately.
- Upload Questions and Time accepts comma-delimited UTF-8 CSV. See public/template.csv. Use columns question,A,B,C,D,answer and the original correct letter. Quote fields containing commas. Choose a subset or the whole paper, duration in minutes and marks. Use 120 for two hours. Saving adds a new copy even if the name matches.
- Saved papers opens the full original key or starts a fresh shuffled attempt. To avoid spoilers choose Take exam.
- Mark for Review & Next flags a question. Revisit from the bottom grid to answer or unflag. Skip preserves existing answers. Clear answer removes a choice. Review & submit links to flagged and unanswered questions. Time keeps running until submission.
- Wait for Saved to attempt history. Retry a failed save before navigating away. History shows completed attempts including the exact option order, response, key, marks and time. Reloading loses in-progress answers. Older offline versions do not transfer automatically.
- This is a personal study app. Anyone with access can see the keys. Exit ends the screen only. Close the browser session on shared computers.

## Deploy on Vercel

This repository includes a Vercel function (`api/index.js`) and routing configuration (`vercel.json`). Vercel does not run `npm start` as a permanent server. Its functions cannot persist a local SQLite file, so the hosted version uses a Turso/libSQL database over HTTPS. Local use still defaults to `data/flight.sqlite`.

1. Create a database in [Turso](https://docs.turso.tech/quickstart) and obtain its database URL and a database auth token with write access. You do not need to create tables manually.
2. Import this repository into Vercel. Set the Root Directory to the folder containing `package.json` and `vercel.json`. Use Framework Preset **Other**, Node.js **22.x**, and leave Build Command and Output Directory overrides disabled. There is no build step. Do not use `npm start` as a build command.
3. Under **Settings → Environment Variables**, add these server-only values for Production (and Preview if you use preview deployments):

   | Variable | Value |
   | --- | --- |
   | `APP_PASSWORD` | A long, unique password for your shared student profile |
   | `TURSO_DATABASE_URL` | The database URL from Turso, such as `libsql://your-database.turso.io` |
   | `TURSO_AUTH_TOKEN` | A database token with read and write access |

4. Deploy the updated repository, or redeploy after changing environment variables. Open the deployment URL and sign in as **student** with your `APP_PASSWORD`.
5. Upload a small paper, finish an attempt, then refresh and check Saved papers and Attempt history. Open the same deployment on another device to use the shared records.

Never put the database token or password in frontend files or commit them. Do not set `DATA_DIR=/tmp` on Vercel: scratch files can disappear and cannot provide shared history. A missing database setting returns an explanatory error instead of silently losing records. The server limits uploads to 4 MB so they fit under Vercel's function request limit.

Existing laptop records stay in the local database. Deploying does not transfer them to Turso automatically. To migrate them, use [Turso's SQLite migration instructions](https://docs.turso.tech/cloud/migrate-to-turso) with a copy of the database taken while the laptop server is stopped.

If deployment fails, check **Deployments → latest deployment → Build Logs**. For a request failure, check **Logs**. A 401 response asks for the student login; a 503 with a setup message means an environment variable is missing or the database connection was rejected. Confirm the deployed commit includes `api/index.js`, `app.js`, `storage.js`, and `vercel.json`.

See [Vercel Node.js functions](https://vercel.com/docs/functions/runtimes/node-js), [Vercel filesystem limits](https://vercel.com/docs/functions/runtimes#file-system-support), and [Turso's HTTP API](https://docs.turso.tech/sdk/http/reference).

## Git and access from other devices

Commit the folder contents including .gitignore to your repository. The ignore rules exclude local databases, saved history, environment files and node_modules. Keep credentials out of the repo. Git stores the code. To share a single history between devices, run one Node server with a persistent writable disk. Static hosting (including GitHub Pages) alone cannot run server.js.

1. Connect the repository to a Node web host with HTTPS and persistent storage. Select Node 22 (at least 22.12.0), one running instance and start command npm start. No build step is needed.
2. Mount persistent storage at /data and set DATA_DIR=/data, HOST=0.0.0.0 and APP_PASSWORD to a long unique secret in the host settings. Use the port assigned by the host through PORT (default 3000). Only expose through HTTPS. Use a TCP health check if required.
3. Open the same hosted URL on each device. Sign in as student with that password. This is a single shared profile. Browser Basic authentication can remain cached until browser shutdown.
4. Local defaults use data/flight.sqlite. Back it up with the server stopped. To migrate records copy the database to the mounted directory with both servers stopped before using the new server. Separate installations have separate histories. Never commit the database.
