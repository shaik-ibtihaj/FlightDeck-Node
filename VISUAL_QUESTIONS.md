# Visual question papers

## Configure an existing Supabase project

1. Confirm migrations 001 and 002 are already installed. Open the SQL Editor for your test project and run the complete `supabase/migrations/003_visual_questions.sql` migration once. A new project needs 001, 002 and 003 in order.
2. Keep the existing Google provider, redirect URLs, application origin and publishable key. This feature requires **zero new environment variables**.
3. Test with two accounts before releasing the updated app and migration together. Save a ZIP as the first user. Copy a diagram URL and open it as the second user. The first user should receive an image and the second a 404. An anonymous request should receive a 401.

The migration adds nullable image references to questions and creates `public.exam_media`. The table stores binary images in PostgreSQL. RLS restricts reads to the owner and table grants deny direct client writes. Saving a paper and attaching its images is a single transaction. When an attempt starts, it gets one copy of each distinct diagram it uses. Historical results survive editing or deleting the source paper. Deleting an attempt removes its copies. Allow for this per-attempt usage when planning database capacity.

The migration contains the complete access policies. No Storage bucket, public image hosting, service-role key or filesystem volume is needed. The application serves each private image through a same-origin authenticated route. Its response uses `Cache-Control: no-store`. [Supabase row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security)

## Prepare an upload

Use **Upload Questions** to download the standard CSV, the image CSV template or the working ten-question ZIP. The ZIP contains the actual images referenced by the image template. You can also try all three from public browser practice.

Keep `question,A,B,C,D,answer`. The optional columns are `explanation`, `question_image`, `option_a_image`, `option_b_image`, `option_c_image` and `option_d_image`. A prompt or an option may have text, an image, or both. Each of the four options must be distinct. Use its original letter for the answer. Provide a text description alongside diagrams when the question permits it.

Place exactly one UTF-8 CSV at the archive root and the referenced files directly in `images/`. Use case-matching filenames such as `q1.png` or `images/q1.png`. Use letters, numbers, spaces, periods, underscores or hyphens in filenames. ZIP the contents of the paper folder so the CSV is at the root. Empty image cells are valid. A standalone CSV must have empty image cells.

| Limit | Maximum |
| --- | --- |
| Questions per paper | 500 |
| CSV | 1 MB |
| ZIP, compressed and expanded | 3 MB each |
| ZIP entries, including directory entries | 128 |
| Individual PNG, JPEG or WebP | 500 KB |
| Combined images | 2 MB |
| Individual diagram dimensions | 8 megapixels and 8192 pixels on either side |

The browser checks archive entries and expands them in memory. The upload preview permits inspection before saving. The authenticated API independently verifies the submitted image bytes, type, dimensions and content identifiers, and decodes the images before calling the database. The caps keep the JSON save request below the Vercel function request limit. [Vercel function limits](https://vercel.com/docs/functions/limitations)

In an exam, select an answer by clicking its figure, letter, or text. Use the option’s **Enlarge** button or click the question diagram to zoom in. The timer continues while the diagram is open. Public practice keeps its saved papers and completed attempts in the current browser profile, subject to that browser’s storage quota. Use the signed-in app for cloud storage and resuming an active exam after a refresh.

## Local verification

Use Node 22.12 or a later 22.x release. From the project root on Windows, run these commands.

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run build
npm.cmd run test:browser
npm.cmd start
```

Open `http://localhost:3000/practice` for local browser practice. To use a disposable Supabase project, follow SETUP.md, apply migration 003 and open the configured application origin. If Edge is installed elsewhere, set `BROWSER_PATH` to the path of your Chromium-family browser before running the browser suite.

The test suite executes the actual migrations and existing security SQL in an in-memory PostgreSQL engine with a minimal Supabase Auth schema. Separate browser tests exercise the real interface and Node handler against a Supabase HTTP test double. Hosted OAuth, hosted PostgREST and Vercel deployment require a separate integration check.

