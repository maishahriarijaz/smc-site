# SMC Site - v37 codebase copy

This is a copy of the `Shafik Sir` project (**sites_v37-hardened-clean**), made for sharing/inspection.

## Credentials: what is and is not in this copy

**This copy is NOT redacted.** An earlier version of this file said all real values were replaced with
placeholders. That was wrong, and it is corrected here.

| Item | In this copy? | Is it a secret? |
|---|---|---|
| Supabase Project URL (`https://smydddymqgurntcgnuds.supabase.co`) | Yes - `smc-site/index.html`, `smc-site/admin/index.html`, `smc-site/admin/mcq/index.html`, `DEPLOYMENT_CONFIG.md` | No. It is visible in the browser of every visitor. |
| Supabase **anon** key (JWT with `"role":"anon"`) | Yes - same four files | No. It is designed to be public; what it may do is decided by Row Level Security and function grants in `sql/`. |
| Supabase `service_role` key, access tokens, Cloudflare / GitHub tokens | **No** - searched for; none found | Yes. Never put one in an HTML file. |
| ImgBB upload key | **No** - typed by the admin into the browser (`localStorage`), never stored in the repo or in a public table | Yes. See `supabase/functions/imgbb-upload` to keep it on the server instead. |

If you share this copy outside the team, you are sharing the project URL. That alone is not an exploit,
but if you want it private, replace the values below before sharing.

## Replacing the project values (only if you want a redacted copy)

```
https://smydddymqgurntcgnuds.supabase.co → https://YOUR-PROJECT-REF.supabase.co
<anon JWT> → YOUR_SUPABASE_ANON_KEY
```

Do this in all four files listed above. Do not deploy the redacted copy: the site refuses to start without a real config .

## ImgBB upload key (admin panel)

By default the admin panel asks for an ImgBB key once and keeps it in that browser's `localStorage`.
Anyone who can run script on the admin page could read it. To remove that exposure:

1. `supabase secrets set IMGBB_API_KEY="<key>"` and `supabase secrets set ALLOWED_ORIGIN="https://shafikmathcare.com,https://smc-admin.pages.dev"`
2. `supabase functions deploy imgbb-upload` (only a signed-in admin, checked with `admin_whoami()`, may call it)
3. In `smc-site/admin/index.html` set `uploadProxy: true` in `window.SMC_CONFIG` and redeploy the admin. The page then deletes its stored key.
4. Rotate the old ImgBB key.

## What was removed from this copy

| Excluded | Reason |
|---|---|
| `.git/` | Full commit history |
| `deploy/` | Generated build zips + combined SQL |
| `.wrangler/` | Local deploy cache |
| `node_modules/`, `__pycache__/`, `*.pyc`, `*.zip` | Build noise |

## To run it yourself

1. Create a Supabase project.
2. Run the SQL steps in order - see `sql/RUN_ORDER.md` (or `sql/build_all.sh` to join them into one file).
3. In `smc-site/index.html`, `smc-site/admin/index.html` and `smc-site/admin/mcq/index.html`, set at the top of `<head>`:

```js
window.SMC_CONFIG = {
 url: "https://YOUR-PROJECT-REF.supabase.co",
 anonKey: "YOUR_SUPABASE_ANON_KEY"
};
```

4. In `smc-site/index.html`, set `GOOGLE_CLIENT_ID` (Google Cloud → OAuth Web client).
 Authorized redirect URI must be `https://YOUR-PROJECT-REF.supabase.co/auth/v1/callback`.
5. Enable Google in Supabase → Auth → Providers, and add admin emails to `admin_login_emails`.

Never put a `service_role` key in the HTML files - they are public.

## Layout

```
smc-site/ public site + admin panel (SPA, single-file each)
sql/ step1 … step53 migrations (run in order; see sql/RUN_ORDER.md)
supabase/functions/ media-sign + imgbb-upload edge functions
docs/ changelog, runbooks
tests/ test suites
archive/ MCQ prototype (student half not deployed; admin half is deployed as smc-site/admin/mcq/) + retired tests
```

## MCQ exams (v35 parts 2–3) - Security Model

The server-side exam engine is back in use for the admin side and is the rule-keeper for the student side (Parts 4–5 wire the student screens).

* **Answer keys** stay in `mcq_answer_keys`, readable only by admin/editor roles; students get questions without answers from `start_exam()` and answers only from `exam_review()` when the exam's review rule allows it.
* **Who can see/take an exam is decided in the database,** not in a page: `exams_read` (row-level security), `get_mcq_catalog()`, `start_exam()` and `exam_ranking()` all apply the same rule (course exam → enrolled; public exam → optional class filter). A student who is not allowed gets no schedule information. Course exam titles are never in the anonymous `get_public_site()` data.
* **Time is the server's:** start gate, timer deadline (`least(start + duration, end)`) and late-submit handling use the database clock, so changing the phone's clock changes nothing.
* **Admin page (`smc-site/admin/mcq/index.html`):** requires the admin panel session (`smc_admin_sess` + `admin_whoami()`; otherwise it redirects to `../`), `noindex,nofollow`, framing blocked by headers, strict CSP (`script-src 'self' 'unsafe-inline'`), no `eval` / `new Function`, no CDN. The only external script is the self-hosted SheetJS (`xlsx.full.min.js`, 0.18.5) used for Excel import/download. Nothing is kept in `localStorage`.
* **Data protection:** an exam with submitted results cannot be deleted (it would cascade-delete the results); start time and duration are locked once students have started.
* **Spreadsheet downloads:** CSV cells that start with `= + - @` are prefixed so Excel does not run them as formulas; the `.xlsx` stores them as plain text.
* **Old v34 browser-only pages** (answers in the page, no server record) are archived and not deployed; the v34 notes remain in `docs/CHANGELOG.md`.
