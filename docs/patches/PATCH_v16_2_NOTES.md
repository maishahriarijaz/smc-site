# v16.2 patch notes

Run `sql/step26_v16_2_fixes.sql` once (after step25, safe to re-run), replace `smc-site/index.html`, and redeploy the Edge Function (`supabase functions deploy media-sign`) if you use protected `storage://` files.

| # | Fix | Where | Tested |
| --- | --- | --- | --- |
| 1 | `media-sign` accepts `storage://course-media/...`; signs exactly `<course_id>/<file>`; rejects `..`, `//`, encoded dots/slashes | `edge-functions/media-sign/index.ts` | Handler against a mocked Supabase |
| 2 | Book stock race: book rows locked (id order) before reservations are read; same book twice in a cart counted together | step26 §1 | Real Postgres: 10 simultaneous orders of 2 vs stock 3 -> before 10 accepted, now 1 |
| 3 | Manual TrxID reuse rejected (live book orders + non-rejected gateway payments, case-insensitive); unique index for the simultaneous case | step26 §2 | Real Postgres: 8 simultaneous same-TrxID orders -> 1 saved |
| 4 | 100%-off coupon (any percent/flat from Admin -> Coupons that brings the total to 0): order saved success/৳0, coupon used once, student enrolled, all in one transaction. Older pending order of that course is closed and its coupon refunded. Admin marking it failed removes enrollment and refunds the coupon | step26 §3 + checkout in `index.html` | Real Postgres: 10 scenarios + 6 simultaneous requests -> 1 order, 1 enrollment, coupon used once. Checkout JS syntax-checked only (not clicked through) |
| 5 | Phone login: failures counted per (phone + caller IP); unknown numbers counted exactly like real ones; per-IP brake (20 fails/10 min) and per-phone ceiling (50 fails/hour) | step26 §4 | Real Postgres: attacker locks only own address, victim on another address signs in; unregistered number now answers "locked" like a registered one |
| 6 | Live classes: YouTube and Facebook video/live links play inside the page (“▶ লাইভ ক্লাস দেখুন”); links that cannot be embedded (Zoom, Meet, YouTube channel, fb.watch, Facebook /share/) get only “লিংক খুলুন ↗”. Facebook also works for recorded-lecture links. Admin shows which kind a link is while typing. CSP `frame-src` now allows `https://www.facebook.com` | `index.html`, `admin/index.html` | Link classification on 18 sample links; tap/close behaviour in a simulated page (jsdom); syntax-checked. NOT tested against real YouTube/Facebook |
| 7 | README: allowed-origins step, step26, regression checklist | `README.md` | - |

## Known limits
* **Live embed depends on the video owner:** YouTube must have “Allow embedding” on, and the Facebook video must be Public. If a platform refuses, the student still has the “লিংক খুলুন ↗” button next to the player.
* Facebook short links (fb.watch, /share/) cannot be embedded; use the full video link (…/videos/123…).
* If the dashboard reloads its data (e.g. after reopening it), an open live player closes and the student taps the button again.
* **Login ceiling:** 50 wrong tries on one phone from many different addresses still locks that phone for 15 minutes (I tested this: the victim is locked). It is the price of stopping distributed password guessing. Supabase Auth rate limits / captcha remain the real defence.
* Caller IP comes from Cloudflare's header, else the last `x-forwarded-for` hop. If Supabase ever stops sending both, all callers share one bucket (`noip`).
* Not tested against real Supabase (Edge Functions, PostgREST, Auth). The login test used a mock `auth.users` with bcrypt hashes.
* The reverse TrxID direction is still open: a TrxID already on a manual book order can still be submitted on the gateway page. Admin verification catches it.
* Reopening a cancelled book order whose TrxID has since been reused raises a unique-violation error for the admin.
* If old data already has duplicate book TrxIDs, step26 skips the unique index and prints a NOTICE with a query to find them.
* The local 5-tries brake in the login form (browser-side) is unchanged.
