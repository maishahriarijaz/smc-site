# SMC v22 — gateway hardening + one-file DB repair

Build strings: `sites_v22-gateway-hardening` (site) / `sites_v22-gateway-hardening-admin` (admin).
Files changed: `smc-site/index.html`, `smc-site/admin/index.html` (build string), new `sql/step37_gateway_repair.sql`.

## Why this release exists (the symptoms you reported, explained)

| Symptom | Real cause | Fixed by |
| --- | --- | --- |
| Checkout does **not redirect to the payment gateway** | The server refused the return address (`bad_return_url`): the site is served over `http://` (payments need https), or the DB still runs the step23 allow-list-only origin check with an EMPTY `gw_settings.origins` (fresh installs), or the RPC grants are missing. v21's code already shows a toast — but on an http site the message was wrong. | `step37` re-asserts the step36 origin rule + all grants + `demo=false`; the site toast now names the https fix when the site itself is not on https. |
| Opening the payment page says **"This payment link is not valid"** | (a) The link was opened directly (`site.com/#pay`) instead of from checkout — by design the bare page refuses, but the title was scary. (b) The site is on `http://` — the return-address check rejected it without explaining why. (c) The DB still runs a pre-step36 function that reported a pending TrxID as unknown. | The bare `#pay` visit now shows the friendly title "পেমেন্ট শুরু হয় স্টোর থেকে"; a non-https store gets its own reason ("সাইটটি https ছাড়া চলছে — SSL চালু করুন"); `gw_get_intent` now reports `already_submitted` / `already_paid` BEFORE anything else, so a TrxID waiting for review (or already verified) can never read as "link not valid". |
| "Old course-buying UI not fully removed" | The deployed file was older than v21 (v20 still had the bKash/Nagad/Rocket tiles + "শীঘ্রই আসছে" state and the fake "waiting for approval" fallback). The v21/v22 source has ONE checkout path only — no `.pm` tiles, no method click handlers, no fake order path. | Verify after deploy: console must print `sites_v22-gateway-hardening`. The test checklist below proves the sheet is the single-path version. |

## What changed in the site (index.html)

1. **`gwErrMsg` (checkout toast):** when `gw_create_intent` answers `bad_return_url` and the page itself is not on https, the message now says the real fix: "নিরাপদ পেমেন্টের জন্য সাইটটি https দিয়ে চালু করতে হবে — হোস্টিং সেটিংসে SSL চালু করার পর আবার চেষ্টা করুন।" (previously it blamed the gateway settings, which was wrong for http deployments).
2. **`#pay` page `start()`:** a rejected return address now distinguishes "https missing" (`pHttp`) from "address not in the allow-list" (`pBack`) — both in Bengali and English.
3. **`#pay` page `showBad()`:** a bare `#pay` visit (the only reason being `pDirect`) gets the friendly title "পেমেন্ট শুরু হয় স্টোর থেকে" / "Payments start from the store" instead of "This payment link is not valid".
4. **`gw_get_intent` handling on the `#pay` page:** `already_paid` is now treated exactly like `already_submitted` — the page returns to the store as DONE instead of painting the "link not valid" card over a payment that is already on file.
5. **`open()` no longer fires the previous order's cancel callback** when a still-open overlay is replaced (previously the "payment incomplete" sheet could stack under the new gateway).
6. Build string bumped to `sites_v22-gateway-hardening` (admin: `-admin`).

No checkout UI changed: the sheet is still the v21 single path (course → coupon → total → "পেমেন্ট করুন" → secure `#pay` page). The book checkout keeps its own method picker (COD/bKash/Nagad/Rocket) — that is by design, not a leftover.

## What changed in the database (step37_gateway_repair.sql — run once, safe to re-run)

One idempotent file that repairs ANY partial state:

* re-creates the gateway tables' policies if missing (unchanged shapes);
* re-asserts `gw_origin_of` / `gw_origin_allowed` / `gw_request_origin` / `gw_public_config` with the step36 semantics (host-only, case/www/slash tolerant, relaxed while the origins list is empty, strict after);
* re-asserts `gw_create_intent` (owner-only course intents, advisory lock), `gw_get_intent` (v22: `already_submitted` / `already_paid` answered first), `gw_submit_payment` (row lock, one pending TrxID per link, trx-reuse refused, rate limits), `gw_admin_set_payment` / `gw_admin_payments` (verify approves the order + grants enrollment, writes the real method, verifier shown);
* grants EXECUTE on every gateway RPC to `anon` + `authenticated` and table grants for the settings row — missing grants are the #1 "worked in dev, 404 in prod" cause;
* forces `gw_settings.demo = false` (a live site must never serve the sample payment);
* keeps the fx/origins constraint guards from step25;
* ends with self-check queries you can paste into the SQL editor.

## Deploy (in order)

1. **Supabase → SQL Editor:** run `sql/step37_gateway_repair.sql` once. Even if step36 ran fine, running it again is harmless and future-proof.
2. **Upload files:** `smc-site/index.html` to the site root, `admin/index.html` into `admin/`, keep `assets/` next to `index.html`.
3. **Hard refresh** and verify: console prints `sites_v22-gateway-hardening` (site) and `sites_v22-gateway-hardening-admin` (admin).
4. **Admin → Website Settings:** add `https://yourdomain.com` to "অতিরিক্ত রিটার্ন অরিজিন" and confirm the bKash/Nagad/Rocket numbers are filled (empty numbers = the method never appears).
5. **Confirm the site is served over https.** An http:// deployment can never pass the payment checks — the payment page now says exactly that instead of "link is not valid".
6. Do **NOT** re-run step21/22/23/25 after step37; if you ever do, re-run step37.

## Test checklist (all verified with an automated headless-browser suite + real Postgres)

* Logged-in student → course → "পেমেন্ট করুন": the secure `#pay` page opens, shows bKash / Nagad / Rocket, amount ৳৫০০.
* Pick a method, submit an 8–12 character TrxID: the overlay closes at once, the dashboard shows "অ্যাডমিন অনুমোদনের অপেক্ষায়", the admin panel lists the TrxID.
* Close the overlay with ✕ before submitting: "পেমেন্ট সম্পূর্ণ হয়নি" with "আবার পেমেন্ট করুন" / "পরে করব" — retry reopens the SAME order.
* A double-submit on the same link reads as success (already submitted), never as an error.
* The same TrxID on a different order is refused (`trx_used`).
* Admin verify → the order turns success and the student is enrolled; reject → the link re-opens.
* Opening `site.com/#pay` directly: friendly "পেমেন্ট শুরু হয় স্টোর থেকে" card (not "link is not valid").
* An `http://` checkout: the payment page/toast says the https requirement explicitly.
* `gw_settings.origins` empty on a fresh install: checkout still works from the site's own https address (relaxed mode); after the admin saves an origin, the list is strict.
