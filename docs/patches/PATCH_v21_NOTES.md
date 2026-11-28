# SMC v21 — payment gateway + course checkout fixes

Build strings: `sites_v21-gateway-fix` (site) / `sites_v21-gateway-fix-admin` (admin).
Files changed: `smc-site/index.html`, `smc-site/admin/index.html`, new `sql/step36_gateway_origin_fix.sql`.

## Root causes (all reproduced in a headless browser against a mock of the Supabase API)
1. **The gateway never opened for course orders.** The payment controller called `gw_create_intent` with the
   anonymous key only. Since step25 (PAY-05) a course intent is owner-only (`orders.user_id = auth.uid()`), so the
   server answered `order_not_found`, `open()` threw, and the sheet's `.catch` silently showed
   "অ্যাডমিন অনুমোদনের অপেক্ষায়" — as if the student had already paid. Fix: the call now goes through the
   session-aware `SMC_RPC` (student token); guests (book checkout) still fall back to the anonymous call.
2. **"This payment link is not valid" / "could not load" inside the payment page.** The embedded page called
   `gw_get_intent` with `{payload:{…}}` and `gw_submit_payment` with `{payload:{…}}`, but the SQL functions are
   `gw_get_intent(p_ref, p_amount)` and `gw_submit_payment(p_payload)`. PostgREST matches body keys to parameter
   names, so both calls 404'd — the page could neither load an order nor accept a TrxID. Fix: correct parameter names
   (and an `Authorization` header for JWT-style anon keys).
3. **Allowed-address (origin) check disagreed between page and database.** `gw_settings.origins` is empty on a
   fresh install and step23 made the server allow-list-only, so every checkout failed `bad_return_url`; typing the
   address as `https://Site.com/` (capital letters, trailing slash, www) made the page and the database disagree
   again. Fix: `sql/step36_gateway_origin_fix.sql` (host-only, lower-case, `www.` ignored; while the list is empty
   the store the browser is really on is accepted; once you save an address the list is strict). The page also
   accepts the address of the site that opened it, and the admin form cleans trailing `/` and capitals.
4. **After "submit TrxID" a whole second copy of the site loaded inside the payment overlay.** The payment page
   navigated its own iframe to the store address. It now tells the parent site directly.
5. **Closing the payment page showed "waiting for admin approval".** Now: "পেমেন্ট সম্পূর্ণ হয়নি" with
   "আবার পেমেন্ট করুন" (re-opens the same order) / "পরে করব". "Waiting for admin approval" appears only after a TrxID
   was really submitted. A TrxID that is already waiting for review is shown as success, never "link not valid".
6. Gateway failures now show a clear message and re-enable the button (bad address setting, order not found,
   session expired, network) instead of pretending the order is done.

## Old course-checkout UI removed from the code
* `buySheet()` rewritten as one path: course, coupon, total, "পেমেন্ট করুন". No bKash/Nagad/Rocket tiles, no
  "শীঘ্রই আসছে" state, no method click handlers; the method is chosen on the gateway page.
* Deleted: the `.pm` markup/handlers, all `.pm` CSS (rules, hover colours, size override), the instant fake-order
  `setTimeout` path, and the dead duplicate `buyc` branch in the dashboard click handler (it used browser-local
  demo orders and was already overridden by the capture handler).
* The phone box is shown only when the profile has no valid phone (the server requires one).

## Deploy
1. Supabase → SQL Editor: run `sql/step36_gateway_origin_fix.sql` once (safe to re-run).
2. Upload both HTML files; hard-refresh; console `SMC_BUILD` must print `sites_v21-gateway-fix` (site).
3. Admin → Website Settings → "অতিরিক্ত রিটার্ন অরিজিন": add `https://yourdomain.com` (recommended, makes the check strict).
4. Do NOT re-run older step files after this (step21/23/25 redefine the functions fixed here); if you do, re-run step36.

## Test checklist
* Logged-in student → course → "পেমেন্ট করুন": payment page opens (`#pay`), shows bKash / Nagad / Rocket.
* Pick a method, enter an 8–12 character TrxID, submit: overlay closes at once, "অ্যাডমিন অনুমোদনের অপেক্ষায়" shows;
  Admin → Orders → gateway payments shows the TrxID.
* Close the overlay with ✕ before submitting: "পেমেন্ট সম্পূর্ণ হয়নি" → "আবার পেমেন্ট করুন" reopens the same order.
* Book checkout as a guest still opens the gateway.
* Automated check done here: headless Chromium + mocked Supabase (old code reproduced the bug; new code passes
  open → submit → pending, cancel → retry, bad-origin message, guest book checkout, demo build). Not tested against
  your live Supabase project or real bKash/Nagad/Rocket transactions.
