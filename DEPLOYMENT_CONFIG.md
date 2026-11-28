# Deployment & control configuration - Shafik Math Care (v38)

Inventory of everything required to deploy and operate the project. Reflects the v29
restructure applied from `SMC-Ijaz`, updated through v38 (scheduled exams in dashboard,
no demo data, payment/exam/abuse/audit/advisor hardening, UI/UX responsive polish, cached `admin/assets/`).

**Build:** `sites_v38-ui-ux-polished` (site, admin, `/mcq/`, `/admin/mcq/`). Verify in the browser console.

---

## 1. Architecture (no build step)

| Piece | What | Where it runs |
|---|---|---|
| Student site | `smc-site/index.html` + `assets/` | Static host (Cloudflare Pages) |
| Admin panel | `smc-site/admin/index.html` + `assets/` + `mcq/` | Second static project / `/admin` path |
| Database + Auth + Storage | Supabase project `smydddymqgurntcgnuds` | Supabase cloud |
| Edge Functions | `supabase/functions/media-sign/` + `imgbb-upload/` | Supabase Edge Functions |
| Schema | `sql/step1…step54` run manually (order: `sql/RUN_ORDER.md`) in the SQL Editor | Postgres |

No bundler, server, or `.env` (the root `package.json` only installs test tooling and is never deployed). Both pages talk to Supabase through
`window.SMC_CONFIG`. `dist/` is gone - deploy from `smc-site/` only.

Repo layout: `docs/` (changelog + patch notes), `tests/` (phase2/3/4),
`archive/mcq-legacy/` (MCQ prototype: admin half deployed from `smc-site/admin/mcq/`, student half not deployed), `supabase/functions/` (edge function).

---

## 2. Already configured inside the package (no action)

| Item | Value | Location |
|---|---|---|
| Supabase URL | `https://smydddymqgurntcgnuds.supabase.co` | `<head>` of both HTML files |
| Anon key | `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNteWRkZHltcWd1cm50Y2dudWRzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQyMDMzMzIsImV4cCI6MjEwOTc3OTMzMn0.zyM17prJsMm4dgQpICJooTfFwX6ZQ7gooNqzspa2kKs` (public by design) | same line |
| Google OAuth Web client ID | `771936724445-rkjahqukufd15kre407j3hikgp3mprn4.apps.googleusercontent.com` | `index.html` → `GOOGLE_CLIENT_ID` |
| CSP, clickjacking guard, empty-config stop | built in | both files |
| Frame-block headers for admin | `X-Frame-Options: DENY`, `frame-ancestors 'none'` | `smc-site/admin/_headers` |
| `/mcq/` on the site → redirect to the dashboard Exams page | redirect page only, **no `_redirects` rule** (a rule would shadow the file) | `smc-site/mcq/index.html` |
| `/mcq/` on the admin project → MCQ admin | the database-connected admin page + `xlsx.full.min.js` (Excel import/download), **no `_redirects` rule** | `smc-site/admin/mcq/` |

Rotating the anon key means editing the **same line in both** `index.html` and `admin/index.html`.

---

## 3. Must configure before going live

### 3.1 Supabase → SQL Editor

Existing install (already at step24/25) - run in order:

```
step25_scale_and_fixes.sql
step26_v16_2_fixes.sql
step27_part_a_dead_controls.sql
step28_v16_5_publish_lockdown.sql
step29_google_only_onboarding.sql
step30_google_only_lockdown.sql
step31_api_grants.sql
step32_public_content_defaults.sql
step13_footer_defaults.sql <-- re-run after 32
step33_hardening.sql
step34_admin_email_login.sql
step35_course_teacher_avatar.sql
step36_gateway_origin_fix.sql
step37_gateway_repair.sql
step38_mcq_v2.sql
step39_payment_order_split.sql
step40_mcq_class_sync.sql
step41_flow_bugfixes.sql
step42_v3_flow_fixes.sql
step43_book_gallery.sql
step44_payment_number.sql <-- ALL DB steps BEFORE the v29 upload
```

Fresh project: `step1 → 2 → 3 → 3b → 6 → 7 → 8 → 9 → 10 → 11 → 12 → 13 → 14 → 15 → 16 →
17 → 18 → 19 → 20 → 21 → 22 → 23 → 24 → 25 → 26 → 27 → 28 → 29 → 30 → 31 → 32 → 13 → 33 →
34 → 35 → 36 → 37 → 38 → 39 → 40 → 41 → 42 → 43 → 44`.
There is no demo seed any more (`step2b_demo_seed.sql` was removed in v36). A database that already loaded it: run `sql/step49_remove_demo_data.sql` once - it removes only untouched sample rows that nothing real depends on.

Every step is idempotent; re-running is safe. Order matters: step42 fixes step39–41, and
steps 39–44 must land before the v29 HTML (the new pages call the new payment columns/RPCs).

### 3.2 Supabase → Authentication

| Setting | Value | Why |
|---|---|---|
| Providers → Google | **ON** + client ID/secret | Student login |
| Providers → Email | **ON** (v19+) | Admin e-mail + password, gated by `admin_login_emails` |
| Anonymous sign-ins | **OFF** | Blocked by the step30 trigger |
| Site URL | `https://yourdomain.com/` | OAuth return |
| Redirect URLs | site root **and** admin URL (add localhost while testing) | OAuth return allow-list |
| Rate limits | tighten token endpoints (e.g. 5–10/min/IP) | brute-force surface |

`docs/GOOGLE_ONLY_SETUP.md` still says "Email provider OFF" - **superseded by v19/step34**.
Email must be ON for admins; only allow-listed addresses can sign up.

Google Cloud (once): OAuth consent screen published; redirect URI exactly
`https://smydddymqgurntcgnuds.supabase.co/auth/v1/callback`.

### 3.3 Supabase → Storage & Edge Function

```
supabase functions deploy media-sign
```

* Private bucket `course-media` is created by `step24`.
* No manual secrets - Supabase injects `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY`.
* Path convention: `course-media/<course_id>/<file>`; 60-minute signed URLs.

### 3.4 Hosting (Cloudflare Pages)

**Project A - site**
* Upload contents of `smc-site/`: `index.html`, `assets/`, `mcq/` (`index.html`, a redirect), `_headers`, `_redirects`, `.assetsignore`. Do **not** upload `smc-site/admin/` to this project.
* No build command, no framework, output directory `.`.
* `/admin` and `/admin/*` 301 to `https://smc-admin.pages.dev/` (`_redirects`) - change if
 the panel lives at `yourdomain.com/admin/`.

**Project B - admin**
* Upload contents of `smc-site/admin/`: `index.html`, **`assets/`** (`favicon.png`, `logo.png`, `logo-stacked-light.png`), **`mcq/`** (`index.html`, `xlsx.full.min.js`, `xlsx.LICENSE.txt` - without it the sidebar link "এক্সাম (MCQ)" gives a 404 and Excel import/download fails), `_headers`, `_redirects`.
* `_headers` applies `X-Frame-Options: DENY` to the whole project, `Cache-Control: no-store` on HTML, and 7-day caching on `/assets/*` and `/mcq/xlsx.full.min.js`.

The deploy bundle is clean: no `dist/`, no test or doc files. The only `mcq` folders are `admin/mcq/` (MCQ admin, admin project) and `mcq/` (redirect page, site project). The two projects are deployed **separately**. Publishing an exam needs no deploy at all: the admin page writes to the database (v35). Nothing under `archive/` is deployed.

### 3.5 Make yourself admin (one-time)

1. Sign in once on the site with the Google account → profile created as `student`.
2. SQL Editor:
 ```sql
 update public.profiles set role = 'admin' where email = 'you@gmail.com';
 ```
3. Optional admin password login:
 ```sql
 insert into public.admin_login_emails(email, note) values ('you@gmail.com', 'owner');
 ```
4. Open the panel → Google (or allow-listed e-mail + password). `admin_whoami()` checks
 `role='admin'` server-side on every load; non-admins are refused and logged out.

### 3.6 App settings (Admin → Website Settings, stored in DB)

| Setting | Effect if missing |
|---|---|
| Allowed origins (`gw_settings.origins`) | Every checkout return URL is rejected |
| bKash / Nagad / Rocket numbers | Manual-payment box is empty |
| Test mode (`gw_settings.demo`) | retired in v36 (the payment page has no sample mode); step49 forces it off |
| ImgBB API key | Banners, teacher photos, book covers/gallery cannot upload |
| Hero / contact / why / steps / FAQ / chat / footer | Those sections stay hidden |
| Batches (classes) | Class dropdowns, course chips and onboarding are empty |

---

## 4. Deploy order (summary)

1. Back up Supabase (PITR marker).
2. Run SQL through `step53` (step47 **before** the admin bundle; step50 = payment hardening, step51 = exam-engine hardening, step52 = order abuse guards, step53 = audit & integrity hardening; see `sql/RUN_ORDER.md`).
3. Deploy Edge Functions (`media-sign`, `imgbb-upload`), then upload site bundle (`smc-site/` without `admin/`) and admin bundle (`smc-site/admin/` including `assets/` and `mcq/`).
4. Hard-refresh → `SMC_BUILD` shows `sites_v37-hardened-clean` on the site, the admin and both MCQ pages.
5. Set origins + payment numbers → test one checkout, verify in Admin → Orders.
6. Smoke tests (production, hard-refresh first): admin sidebar → এক্সাম (MCQ) opens; create a **free public** and a **course** exam as drafts, add questions (typed + Excel import); publishing without a start/end time is refused with a Bangla message; set a schedule and publish; verify the exam appears inside the student dashboard (`/#exams`) with countdown, answer lock, and Excel/CSV results download.

Rollback: redeploy the previous bundle (the DB is additive), or re-run the prior SQL file.

---

## 5. What the admin panel controls

| Section | Controls |
|---|---|
| Overview | revenue, orders, students, stats |
| Courses | courses, banners, curriculum, lectures, pricing, batches |
| Books | catalog, stock, covers + gallery, delivery charges, waitlist |
| Orders | course + book orders, payment verify/reject, payment number, CSV export |
| Students | profiles, block/unblock, class/roll flags |
| Teachers | profiles, photos |
| Routine | live class links (YouTube/Facebook/Zoom/Meet), schedule |
| Media | uploads / protected media paths |
| Settings | CMS, allowed origins, payment numbers, ImgBB key, batches, coupons |
| MCQ admin | separate page `admin/mcq/` (sidebar link) - database-connected: exams (free public / course), schedule, questions, results, Excel/CSV download; same admin login (`admin_whoami()`) |

Server-side gates: `is_admin()`, `admin_whoami()`, `protect_role` (no self-promotion), RLS.

---

## 6. Notes / gotchas

* `docs/GOOGLE_ONLY_SETUP.md` is v18-era; the Auth section above is the current truth (Email ON).
* `og:image` / `twitter:image` are relative - use an absolute URL for correct share cards.
* Protected video/PDF only works after `media-sign` is deployed.
* Payments stay dead until `gw_settings.origins` contains the live origin - the most common
 "checkout fails on a fresh install" cause.
* `smc-site/.assetsignore` still lists `edge-functions/`; harmless leftover now that the
 function lives in `supabase/functions/`.


## v33.3 deploy order (added)
1. Supabase SQL editor: run `sql/step45_v33_security_hardening.sql`, then `sql/step46_v33_2_exam_integrity.sql` (both are safe to re-run; always run step46 after step45).
2. `supabase secrets set ALLOWED_ORIGIN="https://shafikmathcare.com,https://smc-admin.pages.dev"` and redeploy `media-sign`. If this secret is missing the function answers 500 `misconfigured_origin` to everyone (by design).
3. Deploy `smc-site/` (public) and `smc-site/admin/` (admin project). Open the console and run `window.SMC_BUILD` - it must print the value in the `VERSION` file.
4. On a machine with Chrome: `./run_tests.sh` (the browser section is skipped automatically if selenium/Chrome are missing).
