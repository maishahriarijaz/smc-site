# Shafik Math Care

Online mathematics learning platform with a student storefront/dashboard, an operations admin panel, an MCQ exam portal, PostgreSQL/Supabase RPCs, and Supabase Edge Functions.

## Project Layout

```text
smc-site/                  Static frontend (deployed without a bundler)
  index.html               Public site, checkout (#checkout), payment gateway (#pay), and student dashboard
  assets/                  Public images, modular CSS/JS
  mcq/index.html           Redirect to student dashboard (#exams)
  admin/
    index.html             Main admin panel (courses, books, orders, payments, students, CMS, settings)
    assets/                Admin logos, favicon, modular CSS/JS
    mcq/                   MCQ exam management panel + self-hosted SheetJS (xlsx.full.min.js)
sql/
  step1 ... step54         Idempotent SQL migrations (see sql/RUN_ORDER.md)
  build_all.sh             Concatenates step1..step54 into a single SQL script
  _tests_step*/            Scratch PostgreSQL test suites
supabase/functions/
  media-sign/              Signed URL issuer for private course-media storage
  imgbb-upload/            Admin-only image upload proxy
tests/
  run_all.mjs              Cross-platform Node/jsdom test runner (9 suites)
  phase4/                  Static cutover, CSP headers, and Playwright browser smoke checks
  phase5/                  Unit, jsdom behavior, XSS, and SQL safety suites
docs/
  CHANGELOG.md             Release history
  GOOGLE_ONLY_SETUP.md     OAuth setup guide
  PHASE4_MCQ_CUTOVER.md    Database cutover & rollback notes
  ci-workflow.yml          GitHub Actions workflow template
```

## Local Setup

1. Install dev test dependencies (`jsdom`):
   ```bash
   npm install
   ```
2. Configure Supabase (`smc-site/index.html`, `smc-site/admin/index.html`, `smc-site/admin/mcq/index.html` or their extracted `config.js` modules) with your project URL and public `anon` key.
3. Configure Google OAuth Client ID (`GOOGLE_CLIENT_ID` in student config) with callback `https://<PROJECT_REF>.supabase.co/auth/v1/callback`, and add allowed admin emails to `public.admin_login_emails`.

## Database Migrations

Apply SQL files from `sql/` in numeric order (documented in `sql/RUN_ORDER.md`) via the Supabase SQL Editor, or generate a combined script:

```bash
./sql/build_all.sh
```

Always apply database migrations **before** deploying matching frontend updates.

## Running Tests

Run the full Node + jsdom suite:

```bash
npm run test:node
```

On Linux/macOS with Python 3 and optional Chromium (`CHROME_BIN`) / scratch PostgreSQL (`PGHOST`):

```bash
./run_tests.sh
```

## Deployment

- **Public & Student Site (`smc-site/` excluding `admin/`):** Upload `index.html`, `assets/`, `mcq/`, `robots.txt`, `sitemap.xml`, `_headers`, and `_redirects` to the public host (e.g., Cloudflare Pages `smc-site`).
- **Admin Panel (`smc-site/admin/`):** Upload `index.html`, `assets/`, `mcq/`, `_headers`, and `_redirects` to the admin host (e.g., Cloudflare Pages `smc-admin`).
- **Supabase Edge Functions:** Deploy `media-sign` and `imgbb-upload` and set the `ALLOWED_ORIGIN` (and optional `IMGBB_API_KEY`) function secrets.
