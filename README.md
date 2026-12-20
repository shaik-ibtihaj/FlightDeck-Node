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

## Git and access from other devices

Commit the folder contents including .gitignore to your repository. The ignore rules exclude local databases, saved history, environment files and node_modules. Keep credentials out of the repo. Git stores the code. To share a single history between devices, run one Node server with a persistent writable disk. Static hosting (including GitHub Pages) alone cannot run server.js.

1. Connect the repository to a Node web host with HTTPS and persistent storage. Select Node 22 (at least 22.12.0), one running instance and start command npm start. No build step is needed.
2. Mount persistent storage at /data and set DATA_DIR=/data, HOST=0.0.0.0 and APP_PASSWORD to a long unique secret in the host settings. Use the port assigned by the host through PORT (default 3000). Only expose through HTTPS. Use a TCP health check if required.
3. Open the same hosted URL on each device. Sign in as student with that password. This is a single shared profile. Browser Basic authentication can remain cached until browser shutdown.
4. Local defaults use data/flight.sqlite. Back it up with the server stopped. To migrate records copy the database to the mounted directory with both servers stopped before using the new server. Separate installations have separate histories. Never commit the database.
