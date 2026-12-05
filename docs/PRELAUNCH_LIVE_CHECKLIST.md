# Pre-Launch Live & Cross-Browser Verification Checklist

Everything that can run offline with mocks is wired into `./run_tests.sh`. Run the commands below on your local machine (or staging environment) to close the remaining real-runtime checks before going live.

## 1. Cross-Browser Playwright Run (Chromium, Firefox, WebKit/Safari)

Install Playwright and the extra browser engines once:

```bash
pip install playwright
python3 -m playwright install firefox webkit
```

Run the full suite on Chromium, Firefox, and WebKit:

```bash
CHROME_BIN=$(which chromium || which google-chrome) ./run_tests.sh

for b in firefox webkit; do
  BROWSER=$b python3 tests/phase6/browser_checkout.py
  BROWSER=$b python3 tests/phase6/browser_admin_saves.py
  BROWSER=$b python3 tests/phase6/browser_mcq_import.py
  BROWSER=$b python3 tests/phase6/browser_stress.py
done
```

## 2. Real Deno Edge Function Verification

```bash
./tests/phase5/test_deno_functions.sh
supabase functions serve --no-verify-jwt
```

Verify both functions reject disallowed `Origin` headers with `403`, reject missing `Authorization` headers with `401`, and accept a valid student JWT (`media-sign`) or admin JWT (`imgbb-upload`).

## 3. Staging / Live Supabase Smoke Verification

Never run `sql/_tests_step*` against production. On a **staging** Supabase project first, then verify settings on production:

1. **Migration chain**: run `sql/build_all.sh` and apply cleanly to a fresh staging database.
2. **Edge Function secrets**:
   ```bash
   supabase secrets set ALLOWED_ORIGIN="https://shafikmathcare.com,https://smc-admin.pages.dev"
   supabase secrets set IMGBB_API_KEY="<rotated-key>"
   ```
3. **Real auth & RLS smoke check**:
   - Sign in as a test student (Google OAuth), complete onboarding, enroll/purchase a test course, submit a test TrxID, and confirm the student cannot read `mcq_answer_keys` or another student's `orders`.
   - Sign in as an admin on `smc-admin.pages.dev`, verify the payment, confirm the course order, and test saving a course/book and importing a `.xlsx` question sheet.
4. **Public deploy guard**: confirm `smc-site/.assetsignore` excludes `admin/` on the public Cloudflare Pages deploy.
