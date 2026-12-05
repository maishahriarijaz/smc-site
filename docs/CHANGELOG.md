# v38 - UI/UX responsive polish, exam UX fixes & Supabase Advisor hardening (`sites_v38-ui-ux-polished`)
* **Database (`sql/step54_advisor_security_and_perf.sql`, idempotent, run after step53; tests in `sql/_tests_step54/`):**
 * **Security Advisor (`0011`, `0028`):** locked mutable `search_path = public` on all 8 remaining functions (`_lt_fail`, `_lt_locked`, `courses_touch_updated_at`, `gw_origin_of`, `gw_request_origin`, `mcq_deadline`, `mcq_exam_status`, `mcq_score`) and revoked API `EXECUTE` on internal helper `gw_origin_allowed(text)`.
 * **Performance Advisor (`0001`, `0003`, `0004`, `0006`):** added `audit_log_archive_pkey`, created all 14 covering foreign-key indexes, wrapped `auth.uid()` as `(select auth.uid())` across 14 RLS policies (`initPlan` evaluation), and split overlapping `FOR ALL` admin policies into write-only policies (+ unified `reviews` `UPDATE` policy) to clear all 103 duplicate permissive RLS policy warnings.
* **Repo normalization & test-gate repairs (no app behaviour change):**
 * **Line endings:** all text files were CRLF, so `./run_tests.sh` and the 7 other `.sh` scripts died at the shebang (`bash\r`). Converted to LF, set the executable bit on every `.sh`, ensured a final newline, added `.gitattributes` (`eol=lf`; `.ps1` stays CRLF; binaries and the legacy CSV fixtures untouched) and `.editorconfig`. `run_tests.sh` now fails fast if any CRLF text file reappears.
 * **`tests/phase4/check_cutover.py`:** the import-follower in `bundle_assets` now strips the `?v=` cache-buster, which fixes 10 false failures (68 of 68 pass).
 * **`sql/_tests_step54/`:** the runner piped a status line into `psql` and the test used psql variables inside `DO $$` blocks, so it never ran. Rewritten in the step53 style (6 catalog checks, a re-run idempotency check, and a re-check after the re-run); verified to fail on a database without step54.
 * **`sql/_tests_step42/04_mcq_student_flow.sql`:** the 3rd `log_exam_warning` now sends the answers, like the real client, so the score is 1.75 as the README says.
 * **`tests/phase3/`:** README marks the `ui_*.py` scripts as retired (they cannot load the modular admin page) and not counted as coverage.
 * **New browser coverage (`tests/phase6/`, needs `CHROME_BIN`; Supabase fully mocked):** `browser_student.py` (signed-in dashboard pages and the whole exam flow at 360/390/412/768px: start, answer lock, autosave, submit, result, review; no horizontal overflow, no script errors), `browser_admin.py` (unlock with an admin session, open every module at 360-1280px), `browser_mcq_export.py` (downloads the results xlsx and csv and reads them back). Wired into `run_tests.sh`.
* **Public & Student Website UI/UX (`smc-site/index.html`):**
 * **Mobile horizontal overflow fixed:** locked `html, body { max-width: 100%; overflow-x: clip }` so navigating to `#courses`, `#books`, `#book-…`, or `#checkout` on mobile (`375px`) never stretches the layout viewport to `753px`.
 * **Desktop course card layout fixed:** switched `.cg` from `auto-fit` to `auto-fill` starting at `40em` (`640px+`) instead of only `100em` (`1600px+`), preventing a single course card from stretching into a full-width `1164×1015px` billboard on laptops/desktops.
 * **Book detail Add-to-Cart contrast fixed:** `.pbt .rb.o` ("কার্টে যোগ করুন") now renders dark crimson `#b81428` text & icon on soft tint instead of illegible white text on pale pink.
 * **Real book cover thumbnails in Cart & Checkout:** `mini()`, `checkout()`, `clean()`, `fromSite()`, and `cover()` now preserve and render `b.cv` (`books.cover`) instead of always showing a generic `∑` placeholder.
 * **Checkout UX & mobile overlap fixes:** suppressed double native+SVG dropdown arrows on `#ckp .ckf select`, stopped silently adding `৳60` shipping into `সর্বমোট` before a district is selected (now displays `"৳৬০–৳১২০ (জেলা অনুযায়ী)"` and `"৳… + ডেলিভারি"` until district selection), raised tap targets (`.hd .logo`, `.bk-os .cx`, `#ckp .back`, `#ckp .lnk`, `#ckp .it .rm`) to `40–44px`, auto-closed transient Cart/Search sheets on `hashchange`, hid `#pdb` when leaving `#book-…`, and shifted `#fab` above `#pdb` on mobile book detail pages.
 * **Navigation & Dashboard Exams UX:** `navOn()` no longer leaves `"হোম"` highlighted on `#login`/`#checkout`, `"শিক্ষকরা"` links hide automatically when `D.teachers` is empty, leaving `#book-…` for `#teachers`/`#contact` scrolls to the section, and Student Dashboard Exams (`pgEx`) auto-switches away from an empty default tab when exams exist in the other tab (`MX.userTab` preserves manual tab selection).
* **Admin Panel & MCQ Admin UI/UX (`smc-site/admin/index.html`, `smc-site/admin/mcq/index.html`):**
 * **Lock-screen focus shield & mobile `.to-top` clipping fixed:** `#fab-add` and `.to-top` are now `inert` and hidden whenever `#lock-ov` is active, `.to-top` no longer shifts `-50%` off the left viewport edge (`x = -7px` → `x = 14px`) on mobile, and `#lk-forgot` / `#lk-mode` meet `44px` tap targets.
 * **MCQ Publish confirmation clarity:** publishing a public exam with `class_name` set now explicitly warns `"শুধু “<class>” ক্লাসের সাইন-ইন করা শিক্ষার্থীরা"` and shows a `<dt>কারা দেবে</dt>` summary row instead of claiming all students can see it.
* **CI & Tests (`docs/ci-workflow.yml`, `tests/phase5/test_security_and_sql.mjs`):**
 * Added GitHub Actions CI workflow template (`docs/ci-workflow.yml`, copy to `.github/workflows/ci.yml` in GitHub UI to enable) running Node + Python static/cutover suites on push/PR, and expanded `test_security_and_sql.mjs` with `step54` static verification, lock-screen `inert` jsdom checks, and v38 UI/UX guards.

# v37 - audit, integrity & maintainability hardening (`sites_v37-hardened-clean`)
* **Database (`sql/step53_audit_and_integrity_fixes.sql`, run AFTER step52, BEFORE uploading frontend; idempotent; tests in `sql/_tests_step53/`):**
 * **CRITICAL - `log_exam_warning()` deadline bypass closed:** now requires `is_onboarded()` and `not is_student_blocked()`, refuses late `p_answers` past `mcq_deadline(e, a) + 3s` (settling immediately from saved `a.draft` only), and caps `seconds` at `duration_min * 60`.
 * **Consistent 65,536-byte payload cap** across `save_exam_progress()`, `submit_exam()`, and `log_exam_warning()` (fits up to 1,000 UUID-keyed answers while rejecting oversized payloads).
 * **Blocked-student enforcement (`is_student_blocked()`):** enforced consistently in `get_my_curriculum`, `get_my_dashboard` (returns `profile.blocked` and hides courses/routine/exams), `create_course_order`, `create_book_order`, `get_mcq_catalog`, `save_exam_progress`, `submit_exam`, and `log_exam_warning`. Internal helper revoked from API roles; admins exempt.
 * **Payment integrity:** `gw_admin_set_payment()` refuses verifying payments on already-cancelled course/book orders (`order_closed`); `create_course_order__core()` deletes only ONE `coupon_uses` row (`limit 1`) on 100%-off coupon replacement and cancels superseded open `gw_intents`; `_create_book_order_core()` stores `NULL` for `trx_id` on COD/pending-payment orders.
 * **Order abuse guards:** `create_book_order()` validates input before burning `book_phone` / `book_all` quota (with a separate per-IP `book_bad_ip` cap for invalid floods); `track_book_order()` now runs probabilistic `abuse_log` cleanup.
 * **Onboarding hygiene:** restored `step33`'s transaction-local `set_config('smc.onb', '', true)` reset inside `complete_onboarding()` (previously dropped in `step45`).
 * **Indexes:** added `abuse_log_at_idx`, `book_orders_pending_idx`, `mcq_attempts_open_idx`, and `coupon_uses_code_user_idx`.
* **Edge Functions (`supabase/functions/`):**
 * `media-sign`: rejects non-POST methods (`405`) and checks `student_flags.blocked` (`403 account_blocked`) before signing private course media URLs.
 * `imgbb-upload`: enforces `image/(png|jpeg|webp|gif|avif)` MIME type validation (`400 bad_type`) and a 20s upstream fetch timeout (`AbortSignal.timeout`).
* **Frontend (logic, XSS & maintainability only - zero CSS/UI changes):**
 * `smc-site/index.html`: escaped 15+ unescaped dashboard `innerHTML` interpolations (`pgDash`, `cxBan`, `cxList`, `pgCr`, `pgCr0`, `pgOd`, `pgPr`), emptied leftover hardcoded `CAT`/`CXT` sample arrays, removed dead overwritten `pgEx()` / `wrap("pgEx")` / no-op `wrap("pgCo")`, cleaned stale marketing copy in `<meta>` tags, set `w.opener = null` on invoice print popups, and added graceful `blocked` handling in dashboard/exam screen.
 * `smc-site/admin/index.html` + `smc-site/admin/assets/` + `smc-site/admin/_headers`: removed dead 55-line `MK` mock backend (`dQw4w9WgXcQ`), extracted 4 inline base64 PNGs (including a duplicated 45 KB logo) into cacheable `smc-site/admin/assets/{favicon.png,logo.png,logo-stacked-light.png}` (-175 KB HTML size, byte-identical pixels), and added 7-day `Cache-Control` for `/assets/*` and `/mcq/xlsx.full.min.js`.
* **Tests & tooling:**
 * Made `tests/phase5/test_admin_xlsx.mjs` self-contained in pure Node (no Python dependency for fixtures).
 * Added `tests/phase5/test_imgbb_upload.mjs` (12 checks), `tests/phase5/test_security_and_sql.mjs` (SQL static safety `step45`–`step53`, headers/assets/version parity, real jsdom dashboard XSS + blocked-user tests, real jsdom admin panel auth gate tests), `sql/_tests_step53/`, and Windows runner `run_tests.ps1`.
 * Updated `run_tests.sh`, `tests/phase5/test_media_sign.mjs`, `tests/phase5/test_pages.mjs`, `tests/phase5/test_static.py`, and `tests/phase4/check_cutover.py`.

# Order abuse guards (`sql/step52_order_abuse_guards.sql`; no front-end change)
Found while auditing the anonymous RPCs: a guest could place unlimited book orders (rotating phone numbers reserved all stock, the only limit was 5 pending per phone), and `track_book_order` could be tried without limit.
* `create_book_order` is now a wrapper: 30 orders/hour per IP (skipped when no IP header is present, so nobody is locked out), 8/day per phone, 400/10 min overall; admins exempt. A refusal is a normal `{ok:false,msg}` so the page shows the message instead of "internet problem". The real function is `_create_book_order_core`, closed to `anon`/`authenticated`.
* `track_book_order`: 15 failed look-ups per IP or 8 per order number in 10 minutes lock further tries; spaces in the phone are ignored.
* New table `abuse_log` (RLS on, no API access, cleaned after 2 days). Tests: `sql/_tests_step52` (11 checks + re-run).
* Checked and left alone: book-order, tracking and gateway buttons already carry their own busy flags, so no extra front-end guard was needed.

# UI polish (build tag unchanged, `sites_v36-no-demo-data`)
* **Both pages:** modal focus trap + focus return (`[aria-modal]`), offline/online banner, 0.8 s double-tap guard on submit buttons, Bengali-friendly default line-height, touch press state, 44 px tap target for the checkout quantity buttons.
* **Public:** skeleton placeholders for home/books/teachers grids (removed on first render or after 12 s), `content-visibility:auto` on teachers/FAQ.
* **Admin:** type below 12 px raised to 12 px; `transition: all` replaced.

# MCQ exam-engine hardening (`sql/step51_exam_hardening.sql` + the new-exam form in `smc-site/admin/mcq/index.html`; build tag unchanged, `sites_v36-no-demo-data`)
Found with attack tests on a scratch PostgreSQL (`sql/_tests_step51`, 11 checks; 8 of them failed before the fix):
* **Answer key shown while the exam is running:** new exams defaulted to "show answers right after submitting", so a student who finished early could pass the key to classmates still writing. The default (database and admin form) is now "when the exam time ends", and the "right after submitting" option is labelled with the risk. Existing exams keep the mode the admin chose. To switch every exam that is still open: `update mcq_exams set review_mode='after_end' where review_mode='after_submit' and ends_at > now();`
* **Junk answers locked a question forever:** saved answers are permanent, but the server stored any value, so one invalid value (wrong key, number outside the options, nested object) stopped the real answer from ever being saved. Answers are now cleaned on autosave, on the warning save and on submit, and an old junk value no longer blocks the real one.
* **Expired attempts were invisible to the student:** if a tab was closed or a phone died, the admin saw the score but the student's own result list and the ranking showed nothing. `get_mcq_catalog`, `my_exam_results` and `exam_ranking` now settle expired attempts first, from the saved draft.
* **Repeat submit:** a final submit whose reply was lost now returns the stored result (`already: true`) instead of an error. This also covers the third-warning auto-submit followed by the page's own submit.
* **Ranking:** needs a finished attempt (or an ended exam). **Payload cap:** 40,000 bytes for save and submit.
* Unchanged and re-tested: permanent answer lock, 3-second late grace, late submit graded from the draft, other students' attempts untouchable.
* Test updates: step47 A7 and the admin page test now expect the new `after_end` default. The exam-screen test suite is unchanged and passes.

# Payment hardening (`sql/step50_payment_hardening.sql` + messages in `smc-site/index.html`; build tag unchanged, `sites_v36-no-demo-data`)
Found with attack tests on a scratch PostgreSQL (`sql/_tests_step50`, 17 checks; 5 of the first 6 failed before the fix):
* **Coupon bug (money):** `admin_set_order_status` released a coupon whenever the new status was not "confirmed", so re-saving a still-pending order as "pending" freed a single-use coupon and a second student could use it too. It is now released only on cancel (`failed`); reviving a cancelled order takes the slot back or answers `coupon_exhausted`.
* **TrxID on a dead order:** `gw_submit_payment` accepted a TrxID for an order that was already cancelled. It now answers `order_closed`; cancelling an order also cancels its open payment links.
* **Amount changed after the link was made:** the admin could verify money that no longer matched the order. `gw_admin_set_payment` now refuses (`order_amount_changed`), `gw_submit_payment` answers `amount_changed`, and `gw_create_intent` replaces a stale open link.
* **References:** payment references (`AM…`, now 16 hex) and order ids (`TRX…`, `BK…`) came from `md5(random())`; they now come from `gen_random_uuid()`. Old references and ids keep working.
* **Audit log:** new `gw_payment_audit` records every payment submit/verify/reject and every order or book-order status, payment-status and amount change with the acting user. Admins can read it; nobody can write or delete through the API.
* The student payment page shows proper English/Bengali text for `order_closed` and `amount_changed`.
* All earlier payment tests (step39, step42) give the same output as before. `./run_tests.sh` runs the new scratch-database tests when `PGHOST` is set.

# Launch-readiness pass (build tag unchanged, `sites_v36-no-demo-data`; the site is still one `index.html` and one admin `index.html`, nothing was split)
* **Performance:** `assets/favicon.png` 512×512 / 76 KB → 192×192 / 3.6 KB; `logo.png` 212 KB → 29 KB; `logo-footer.png` 301 KB → 38 KB; `logo-stacked-light.png` 51 KB → 9 KB (256-colour PNG, same pixel size, same file names). `/assets/*` now sends `Cache-Control: public, max-age=604800`.
* **SEO:** new `robots.txt` and `sitemap.xml` (home URL only: search engines ignore `#hash` views). Added `og:url`, `og:site_name`, `og:locale`, `twitter:description`, `apple-touch-icon`, schema.org JSON-LD (`EducationalOrganization` + `WebSite`) and a `<noscript>` message.
* **Security:** new edge function `supabase/functions/imgbb-upload` keeps the ImgBB key on the server (admin-only, checked with `admin_whoami()`). Opt-in with `uploadProxy: true` in the admin `SMC_CONFIG`; default `false` = old behaviour, nothing changes until you deploy the function. With `true` the admin page deletes every browser copy of the key.
* **Docs:** `SECURITY_NOTICE.md` corrected (the copy is not redacted; the Supabase URL and anon key are present and are public by design). README, DEPLOYMENT_CONFIG and the notice now all say v36. New `sql/RUN_ORDER.md` + `sql/build_all.sh`.
* **Not changed on purpose:** `script-src 'unsafe-inline'` stays. Removing it needs the inline scripts and the inline `onerror=` / `onclick=` handlers moved out of the HTML, which means splitting the files.

# Client sign-in polish (`smc-site/index.html` + one new asset; build tag unchanged, `sites_v36-no-demo-data`)
* **Bug fixed:** on the profile step (the mandatory form a first-time Google user sees) the "Google দিয়ে চালিয়ে যান" button was still visible above the form. The code sets `hidden` on it, but `.au-g{display:flex}` overrode the attribute, so a half-registered student could click it and be sent back to Google. The sign-in block now has `#au [hidden]{display:none!important}`.
* **Bug fixed:** opening `/#login` directly showed the old title and sentence ("আবার স্বাগতম / লগইন করে তোমার কোর্সগুলো…"): the page rendered before the Google-only copy was installed, and nothing re-rendered it. The v19 override block now re-applies the current mode when it loads.
* **Look:** the sign-in card now matches the admin lock screen: a dark brand cap (light stacked logo, maths-symbol texture) with the white form body overlapping it. New file `smc-site/assets/logo-stacked-light.png` (the same image the admin embeds; `logo-footer.png` has dark lettering and is unreadable on the dark cap). The profile step uses a slimmer cap so the form stays short on a phone. The Google button is the primary action here (56px, border and shadow), where in the admin it is the quiet secondary.
* **Copy:** one sentence says what signing in gives (courses, exams, orders), and a footnote tells first-time students what happens next (no separate password; name, mobile number and class are asked once). The back link said "কোর্স পেজে ফিরে যান" wherever you came from; it now says "ফিরে যান" and is hidden on the success screen. The success line no longer calls the site an "অ্যাপ".
* **Behaviour:** the Google button shows a spinner and "অপেক্ষা করুন…" while the redirect starts, and resets when the student comes back with the browser's back button. A field's red error now clears as soon as the student edits it (it stayed until the next submit). The error shake plays once and is off under `prefers-reduced-motion`.
* **Fixed colours:** the check mark on the success screen (and in its button) was dark on red; it is white now.
* **CSS:** one block, `<style id="au-login-v36">`, last in the document; every rule starts with `#au`, so it wins over the older `.au-*` layers without removing them. Those older rules for the card, back link, Google button and success panel are now overridden and can be pruned later.
* **Not changed:** the sign-in flow (Supabase Google redirect, `complete_onboarding`, the onboarding lock), element IDs, SQL, headers, and the admin lock screen (polished in the entry below; re-checked on a phone with wrong password, empty fields and sign-up, no change needed).
* **Checked:** `CHROME_BIN=… ./run_tests.sh` passes (66 behaviour/static, 7 browser; SQL suite skipped, no SQL touched). A Playwright script drove the page against a blocked backend: first-load copy, Tab order and focus ring, 44px targets, loading state and its reset, the redirect URL unchanged, the profile step (Google button hidden, error clearing), the success screen, 320px width with no sideways scroll. **Not checked:** a real Google round trip (needs the live Supabase project) and the real Outfit / Noto Sans Bengali fonts (blocked in the test sandbox, so spacing was judged with a fallback font).
* **Deploy:** upload `smc-site/index.html` and the new `smc-site/assets/logo-stacked-light.png` together (the page loads the image from `assets/`).

# Admin login page polish (`smc-site/admin/index.html` only; build tag unchanged, `sites_v36-no-demo-data`)
* **Look:** the lock screen is now one dark brand cap (the light stacked logo is used as designed, so the 5-layer outline filter on `.lock-card>img` is gone) with the white form body overlapping it. Left-aligned labels with icons, a filled primary "প্রবেশ করুন" button, Google as the quiet secondary, one footnote line. The all-caps "ADMINISTRATION CONSOLE" pill and the duplicated sentence (subtitle and footer said the same thing) are removed.
* **CSS:** the login rules were spread over eight layered blocks (v4, v8.1, v18, v19 and the base/mobile rules). They are now one block, "Login screen". No `.lk-*`/`.lock-*` rule exists anywhere else.
* **Messages:** errors, info, success and "checking session" now appear in one status note (`#lock-note`, an `aria-live` region) with a tone, instead of replacing the grey subtitle. Empty or malformed e-mail and an empty password are caught inline, with the field marked `aria-invalid` and focused. After a wrong password the field is focused and selected.
* **Controls:** show/hide password button, Caps Lock hint, spinner + disabled buttons while a request is running (also while a stored session is being checked, so the form no longer flashes before auto-unlock), "forgot password" hidden in sign-up mode, `name`/`inputmode`/`autocapitalize`/`enterkeyhint` attributes for password managers and phone keyboards.
* **Focus and safety:** desktop focuses the e-mail field (was: the Google button, with a stray ring); phones do not open the keyboard by themselves. While the lock screen is shown, the sidebar, workspace and bottom bar are `inert` (Tab could reach them before); this follows the overlay's `hidden` attribute. The typed password is cleared on every lock and unlock. An idle lock now says why.
* **Not changed:** the sign-in flow itself (`SMCL.password/signup/recover/google/restore`), element IDs used by the tests, the setup messages that mention `admin_login_emails`, SQL, headers, or any other page. The e-mail field has no placeholder on purpose: `tests/phase5/test_pages.mjs` rejects `example.com` in the admin page.
* **Checked:** `run_tests.sh` passes (66 behaviour/static, 7 browser; SQL suite skipped, no SQL touched). Also driven in Chromium against a faked Supabase: empty/invalid input, wrong password, non-admin account, successful login and re-lock, sign-up mode, password reveal, Caps Lock, stored-session restore, Tab order, phone viewport (390 px).

# v36 - no demo mode, no sample data (`sites_v36-no-demo-data`)
* **Rule:** every section on the site and in both admin panels is filled from the server only. A section the server has nothing for is empty (or hidden). Nothing is built into the pages.
* **Public site (`smc-site/index.html`):** removed the whole demo mode (`IS_DEMO`, `?demo=1`, the demo login `demo123`, the fake Google login, the reset code printed on screen, the built-in sample website `SMC_DEMO_SITE`, sample batches, books, routine, exams (`example.com`), dashboard data, the in-browser demo orders and the demo payment backend/sheet). The page now refuses to run without `SMC_CONFIG` on every host.
* **Placeholders removed:** `017XXXXXXXXX`, `support@…`, the hardcoded `MATH10` coupon, the fake fallback teacher on course pages, the About page's invented numbers/quote/teachers/testimonials, and the fixed "২৪/৭ সাপোর্ট", "৩ মাস", COD and call-to-action marketing copy. The dashboard support/coupon cards and the chat quick replies are built from server settings (`settings.support`/`contact`, `dashboard.coupon`, `chat_qa`); a missing value removes its row/button/card. About blocks, routine and book cards hide when empty.
* **Admin (`admin/index.html`):** removed demo mode (demo login, seed data for orders/students/teachers/coupons/reviews/announcements, in-browser demo gateway store, sample book orders, "reset demo data", the stub "manual order" action). The local state now starts empty. The gateway "test mode" switch is gone (the payment page has no sample mode); the settings form always saves `demo:false`.
* **Admin MCQ (`admin/mcq/index.html`):** same strict guard (no dev-host or `?demo=1` exception).
* **SQL:** new `sql/step49_remove_demo_data.sql` (run once on a database that loaded the old demo seed; matches exact seed values and skips anything with enrolments, orders, lectures, book orders or coupon use). `sql/step2b_demo_seed.sql` deleted. `step32` no longer seeds the invented About quote.
* **Tests:** `tests/phase5/test_pages.mjs` now checks the strict guard for all three pages (every host, no bypass) and fails if any page contains demo/sample/placeholder markers.
* **Not changed:** the inert browser-only account store of the old prototype (switched off on the live site since v18) is still in `index.html`.
* **Checked:** `run_tests.sh` 66 behaviour/static checks pass; no newly undefined identifiers (ESLint `no-undef` before/after); the public page boots against an empty server with 0 script errors. **Not run here:** the browser section and the SQL section (no Chromium / PostgreSQL available) - run step49 on a scratch copy first.
* **Deploy:** (1) back up the database; (2) run `step49_remove_demo_data.sql` once; (3) upload `smc-site/` (all four pages carry the new build tag). Confirm `sites_v36-no-demo-data` in the console.

# v35 (part 7) - course drill-down design (`sites_v35-exams-in-dashboard-p7`)
* **Changed file:** `smc-site/index.html` only: a CSS block (`<style id="cx-redesign-v35p7">`) at the end of the document, plus the build tag. No JavaScript, markup, or SQL change. The block sits last so it wins over the older overrides in the cascade.
* **Hero card (enrolled course, subject, chapter):** compact. A course banner is now a 16:9 thumbnail beside the title (phone ~30% of the width, desktop 22vw up to 16rem), not a full-width picture. Smaller title, tighter padding, thinner progress line. Overlay on the banner removed.
* **Lists (subjects, chapters, lectures):** phone = rows (thumbnail 6.5rem on the left, title and count on the right) with no outer frame. Tablet/desktop (≥ 47.5em) = a tile grid of 13.5rem minimum.
* **Cards without a banner:** were blank white boxes with the title hidden (an older `!important` rule, `.cx-th:not(.im)`). They now show the course gradient with the number badge. The badge rule is `!important` because the older rule that hides children is too.
* **Empty states inside cards:** one padding layer instead of two.
* **Checked:** Playwright screenshots at 412 px and 1280 px with a faked signed-in backend (banner images are generated placeholders, not real uploads). The full gate passes (66 behaviour/static, 7 browser, 52 SQL). Production CSP allows inline styles (`style-src 'self' 'unsafe-inline'`), so the block applies.
* **Not changed:** the lecture player, Exams, Courses, and the admin.
* **Deploy:** upload `smc-site/index.html` (site root). The admin project and `mcq/index.html` changed only in the build tag, so redeploy the admin folder as well for a consistent `SMC_BUILD`. Confirm `sites_v35-exams-in-dashboard-p7` on all four pages.

# v35 (part 6) - tests and release gate (`sites_v35-exams-in-dashboard-p6`)
* **Bug fix - reload on `#exams` (`smc-site/index.html`, session-restore branch):** a signed-in student who opened `/#exams` (including every old `/mcq/` link, which redirects there) landed on the home page instead of the Exams page. The restore code called `auLeave()` (which clears the pending navigation) before reading it, so the replay never ran. The read now happens first. Verified: the original page ends on the home page with no Exams tab, the fixed page opens Exams. This is the only functional change to the page; the rest of the diff is the build tag.
* **Build tag:** `sites_v35-exams-in-dashboard-p6` in `VERSION` and the four deployed pages (`index.html`, `admin/index.html`, `admin/mcq/index.html`, `mcq/index.html`). Verify it in the console after the deploy.
* **New test:** `tests/phase5/test_mcq_redirect.mjs` - 11 checks: `/mcq/` is only a redirect to `../#exams` with no exam code; no MCQ link or label in the public header or drawer; `/#exams` opens the Exams page without a click; a logged-out visitor gets the sign-in sheet and no exam RPC is called. It fails on the pre-fix page (mutation-checked).
* **Test updates:** `tests/phase5/test_student_exams.mjs` no longer calls `pfOpen('ex')` itself. It used to open the page a second time, which re-rendered the list and detached the card nodes the countdown test held (the countdown checks failed intermittently in the gate). Now the test uses the real route. `test_pages.mjs` checks `isSupabaseConfigured()` in the three pages that use Supabase (the `/mcq/` redirect has no config). `check_cutover.py` checks the dashboard exam screen instead of the old live page, and its browser section now checks the redirect and the absence of an MCQ link.
* **Retired:** `tests/phase5/test_student_sync.mjs` tested the old live student page. Moved to `archive/mcq-legacy/retired-tests/`; autosave is covered by `test_exam_screen.mjs`.
* **Release gate:** `run_tests.sh` now fails when jsdom is missing (the behaviour tests never skip silently). Setup: `npm install` once in the repo root (`package.json` pins `jsdom` 24.1.0; `node_modules/` is git-ignored). The SQL suite `sql/_tests_step47/run_scratch.sh` runs when `PGHOST` is set.
* **Results on this build:** `CHROME_BIN=… PGHOST=… ./run_tests.sh` passes with every section on (exit 0): 66 behaviour/static checks, 7 browser checks, 52 SQL checks.
* **Results (earlier list, same build):** Student exams 45/45, exam screen 49/49, admin exams 51/51, redirect 11/11, pages 24/24, media-sign 12/12, XLSX 9/9, static 35/35. SQL `sql/_tests_step47` 52/52 on PostgreSQL 16 (run through `run_tests.sh` with `PGHOST` set), and re-running step47 is clean.
* **Browser (verified):** `tests/phase4/browser_check.py` runs the browser checks with Playwright (1.63) against Chromium 153 (`CHROME_BIN`): public site has no MCQ link, `/mcq/` redirects to the dashboard, admin sidebar link, unsigned `/admin/mcq/` goes to the login gate, no uncaught JavaScript errors - 7/7. A mutation check (a public MCQ link added) makes it fail. It is run by `./run_tests.sh` when `CHROME_BIN` is set.
* **Selenium section (not executed):** the Selenium version of the same checks in `check_cutover.py` section [E] is corrected to the verified behaviour, but it could not be run here (no chromedriver can be downloaded in this environment). It now prints a skip instead of crashing when Chrome cannot start. Use `browser_check.py` where Selenium is not set up.
* **Dead code (verified at runtime):** an older `pgEx` definition and its `wrap("pgEx", …)` call in `index.html` are overwritten by the later `window.pgEx = …` before the page runs; after load, `window.pgEx` is the Part 4 renderer. Safe to delete in a separate cleanup; not changed here.
* **Deploy order:** (1) if `sql/step47_v35_scheduled_exams.sql` is not yet on production, run it first (it is required by the Part 2–5 pages); (2) upload `smc-site/index.html` and `smc-site/mcq/index.html` to the site project; (3) upload the admin project folder `smc-site/admin/` (its build tag changed, so the whole folder is redeployed). Then check `SMC_BUILD` shows `sites_v35-exams-in-dashboard-p6` on all four pages.

# v35 (part 5) - the exam screen (`sites_v35-exams-in-dashboard-p5`)
* **Changed file:** `smc-site/index.html` only (module "" in `#smc-student`, plus CSS). No SQL: uses `start_exam`, `save_exam_progress`, `log_exam_warning`, `submit_exam`, `exam_review`, `get_mcq_catalog` from step46/47. With this part Part 4's Start button and the waiting-room auto-start work (`window.SMC_EXAM_RUN(examId)` is now defined).
* **Start:** `start_exam` (it resumes a running attempt, so a refresh or re-entry never burns another attempt). A server message (not enrolled, limit reached, ended …) is shown as-is. "Not started yet" (server clock a moment behind) retries up to 6 s. Network failure shows a retry button.
* **Screen:** full-screen layer, one scrolling page of questions, sticky bar with timer, answered count, progress, autosave status and the Submit button. No back button while the exam runs; Escape does nothing; right-click/copy/cut/paste/selection are blocked. Leaving the dashboard (browser back) or logging out tears the screen down; the attempt keeps running on the server and can be resumed from the list.
* **One-tap answer lock:** the first tap on an option locks it (marked, others dimmed, "✓ লক"); a second tap does nothing. Restored answers are locked too. The server also never lets a saved answer be overwritten.
* **Shuffled options:** when the exam shuffles options, the order is a function of attempt id + question id (same after refresh) and the saved answer is the REAL option index.
* **Autosave:** `save_exam_progress` with a growing version, 0.7 s after a tap (taps are batched); `stale_draft` → version jumps above the server's; failures (offline) keep the answers dirty and retry every 4 s; status text "সেভ হয়েছে ✓ / সেভ হচ্ছে… / ইন্টারনেট নেই".
* **Timer:** server `seconds_left` on `performance.now()`, and never more than the wall clock allows (so a phone that slept catches up, and moving the clock back adds nothing). At zero `submit_exam` is called automatically (paced at one try per 3 s while offline) and the result shows a "time up" note.
* **Tab / app switching:** counted silently with `log_exam_warning` (it carries the latest answers). No popup, banner or text. Failed reports stay queued and are retried. The 3rd one makes the server submit; the page then reads the stored result from the catalogue and opens the result screen.
* **Submit:** asks first ("N questions unanswered"), then `submit_exam`; if the attempt is already closed it reads the stored result instead. Result screen: percent ring, message tier, score/correct/wrong/skipped/total, "answers & explanations" (Part 4's review) and "back to the list". The list is refreshed.
* **Tests:** `tests/phase5/test_exam_screen.mjs` - 49 checks (start/resume, lock, escaped text, shuffle mapping, autosave versions, stale + offline retry, silent warnings ×3, confirm/submit, time-up auto submit with a failing network, review, refusals, cannot-close, copy blocked). `test_student_exams.mjs` (Part 4) now removes the exam screen first to keep testing Part 4's "no exam screen yet" behaviour. Other suites unchanged vs v35 p4.
* **Not done:** Part 6 - rewrite the stale student-side tests (`test_student_sync`, the `mcq/` assertions in `check_cutover.py`, the `isSupabaseConfigured` identity check) and make the release gate.

# v35 (part 4) - the Exams page in the student dashboard (`sites_v35-exams-in-dashboard-p4`)
* **Changed file:** `smc-site/index.html` only. No SQL (uses `get_mcq_catalog()`, `exam_review()` from step47). Release the site bundle only together with Part 5: the Start button needs the exam screen.
* **Exams page** (sidebar and title now "Exams", was "Public Exams"): tabs **আমার কোর্সের এক্সাম** (grouped by course), **ফ্রি পাবলিক এক্সাম** (plus the old link-only exams), **ফলাফল** (taken exams, newest first, plus the older course results and their average). Default tab: course if the student has course exams, else public.
* **Cards follow the server state:** upcoming (live countdown; button disabled until the waiting room opens `pre_minutes` before the start), open (time left; Start / Continue; "attempt limit used" when none left; a late-start note, because the timer stops at the exam end), finished (score, correct/wrong/skipped/total, "view answers"; "did not take part" when none).
* **Clock:** countdowns use `performance.now()` from the server's `seconds_to_start`/`seconds_to_end` (measured when the answer arrives, so latency only lengthens it). Changing the phone's date/time does not move them. One 1-second timer updates the text in place. At zero, and when the phone wakes up, the page asks the server again; the server decides. List refreshes when older than 30 s.
* **Waiting room** (full-screen layer): big countdown, exam details, short rules (no mention of tab switching). At zero it re-asks the server and, if the exam is open, calls the exam screen by itself; it re-syncs every 20 s so an admin schedule change is picked up.
* **Answer review** (full-screen layer): per question right/wrong/skipped, correct option, the student's pick, explanation. Question text is shown as plain text (escaped). When the server says answers are not available yet, the reason is shown in Bangla.
* **Enrolled course page → Exams tab:** that course's scheduled exams with the same cards (plus the old link exams and results). **Dashboard overview:** the exams card counts open + upcoming exams plus link exams. Dates read like "১৬ নভেম্বর, রাত ৮:০০".
* **Hand-off to Part 5:** `window.SMC_EXAM_RUN(examId, ctx)` is the exam screen; Part 4 does not define it. Without it Start and the waiting-room auto-start only show "পরীক্ষার স্ক্রিন শীঘ্রই চালু হবে". Part 4 never calls `start_exam`, so no attempt is used. `window.SMC_EXAMS = { load, find, review, close }` is exposed for Part 5's result screen.
* **Tests:** `tests/phase5/test_student_exams.mjs` - 45 checks on the real page with a fake backend (jsdom; skips with a notice if jsdom is missing): tabs and counts, card states, in-place countdown, phone clock moved +1 h, markup escaped, review, waiting room auto-open, no early `start_exam`, Part 5 hook, course page tab, dashboard count, load failure + retry. Other suites give the same results as v35 p2-3 (the stale student-side checks stay red until Part 6).
* **Not done here:** Part 5 (exam screen: one-tap answer lock, timer, silent tab-switch counting, autosave/resume), Part 6 (rewrite stale tests, release gate).

# v35 (parts 2 + 3) - scheduled-only exams in the database, and the new admin MCQ page (`sites_v35-exams-in-dashboard-p2-3`)
* **Part 2 - database (`sql/step47_v35_scheduled_exams.sql`, run AFTER step46, BEFORE uploading the admin page; idempotent):**
 * `mcq_exams` gets `audience` (`public` | `course`) and `course_id`; `review_mode` now defaults to `after_submit`.
 * **Schedule guard (trigger):** `exam_type` is always `scheduled` (no live exams). A published exam must have a start time, an end time, and an end that leaves room for the full duration; a new publish cannot have its end in the past; a course exam must name a course. Once students have started, start time and duration are locked (the end time can still be extended).
 * **Delete guard (trigger):** an exam with submitted results can no longer be deleted. `mcq_attempts.exam_id` is `ON DELETE CASCADE`, so deleting the exam used to erase every student's result silently.
 * **Audience rules:** course exam → student must be enrolled (`enrollments`); public exam → any signed-in, onboarded student (the optional class filter still applies, whitespace/case tolerant). Enforced in `exams_read` (RLS), `get_mcq_catalog()`, `start_exam()` and `exam_ranking()`.
 * **`get_mcq_catalog()`** returns, per exam: `audience`, `course_id`, `course_title`, `state` (`upcoming` | `open` | `finished`, server clock), `seconds_to_start`, `seconds_to_end`, `can_start`, `in_progress` (attempt id), `my_last` (attempt, score, correct, wrong, skipped, total). Old keys are kept. Finished exams stay listed for 30 days, and forever for students who took them.
 * **`start_exam()`** returns `not_enrolled` / `class_mismatch` / `not_scheduled` / `not_started` (with `starts_at`, `seconds_to_start`, `pre_minutes`, `server_now` for the countdown) / `ended` / `limit`; a started exam returns `late_join` and a deadline of `least(start + duration, ends_at)`. A student who is not allowed learns nothing about the schedule.
 * **Bug fix - `exam_review()`:** step46's version read `k.explanation`, a column that does not exist on `mcq_answer_keys`, so every answer review failed with `column k.explanation does not exist`. Fixed (the explanation is on `mcq_questions`); the response also carries `title`, `score`, `correct`, `wrong`, `skipped`, `total`.
 * **Bug fix - class match:** step46 had overwritten step41's whitespace-tolerant class comparison, so a student whose class was stored as `" class 10 "` saw no exams. Fixed in the catalogue and in `start_exam()`.
 * `get_public_site()` (copy of the step43 function, only the `mcq_exams` part changed): the anonymous exam list now holds public-audience exams only; course exams are never listed to visitors.
 * `admin_exam_list()` (new): exams with `status`, `question_count`, `submitted_count`, `course_title`, plus the course list, in one call.
 * Unchanged on purpose: `submit_exam`, `save_exam_progress`, `log_exam_warning`, `mcq_finalize_stale`, and the old live RPCs (`admin_live_*`, `live_exam_status`) which stay in the database, unused. `mcq_deadline()` lost its live branch. No existing row is modified. Legacy published exams without a schedule stay in the table but cannot be started and show as drafts.
* **Part 3 - admin page (`smc-site/admin/mcq/index.html`, admin project):** rebuilt from the database-connected v33.3 page (it already uses the admin session and the RPCs) and changed to the v35 flow.
 * Tabs: হোম, পরীক্ষা, প্রশ্ন ও ক্লাস, ফলাফল. The **Live tab and the exam-type choice are gone**.
 * **New exam:** name → **ফ্রি পাবলিক / কোর্সভিত্তিক** (course picker, from the database) → optional class/subject/topic → start time, duration, end time (the end fills itself as start + duration) → marking, attempts, waiting-room minutes, review mode (default "right after submitting"), shuffles. A draft may be saved without a schedule; publishing needs one.
 * **Publishing saves to the database.** The `exam-config.js` download/upload step and the পাবলিশ tab are gone. Publishing asks for confirmation (audience, schedule, question count); unpublishing a running exam and deleting an exam also ask. An exam with results cannot be deleted. Server refusals are shown in Bangla.
 * **Plain status per exam:** Draft / Scheduled (আসন্ন) / Running (চলছে) / Finished (শেষ) on the server clock; audience filter (all / free public / course / each course); the status updates itself while the page is open.
 * **Results** come from the database (`admin_exam_results`, `admin_exam_question_stats`). New **Excel (.xlsx)** download (Results + Question stats sheets, via the self-hosted `xlsx.full.min.js`) next to CSV (UTF-8 BOM, formula-looking names neutralised). This replaces the broken spreadsheet download of the v5 page.
 * Questions tab: each exam is labelled with its audience; a banner warns when editing a started exam ("regrade after fixing an answer").
* **Removed / moved:** `smc-site/mcq/exam-config.js` (unused since Part 1) and the replaced v5 admin page are kept in `archive/mcq-v5-admin-prototype/`.
* **Tests:** `sql/_tests_step47/` - 51 self-checking assertions run on a scratch PostgreSQL 16 with steps 1–47 applied (`run_scratch.sh`; it also re-applies step47 to prove it is idempotent); `tests/phase5/test_admin_exams.mjs` - 51 checks that drive the real admin page against a fake backend (needs `npm i jsdom`, skips with a notice otherwise). `tests/phase4/check_cutover.py`: the admin assertions now describe the new page (no live RPCs, `admin_exam_list`, only the self-hosted `xlsx.full.min.js`).
* **Still red until Parts 4–6 (student side):** `test_student_sync.mjs`, the `mcq/` student-portal assertions of `check_cutover.py`, and "isSupabaseConfigured() is identical in all 4 pages" (the redirect page has none). `./run_tests.sh` is not a release gate yet.
* **Decisions applied (defaults from the plan, not yet confirmed by you):** late joiner's timer stops at the exam end; public exams need Google sign-in; answers/explanations right after submitting (per-exam setting); one attempt (per-exam setting). All four are data/UI defaults, easy to change.
* **Release order:** back up → run `step47` → upload the admin bundle (`admin/mcq/` incl. `xlsx.full.min.js`) → upload the site bundle. Students still cannot take exams until Parts 4–5 ship.

# v35 (part 1) - exams move into the student dashboard: public-site MCQ entry removed (`sites_v35-exams-in-dashboard-p1`)
* **Direction (new rules, being built part by part):** exams are taken only inside the student dashboard; every exam is scheduled (start time + duration, no "live now"); every exam is either public/free or tied to a course; before the start time a student sees a countdown and the exam opens by itself.
* **Part 1 (this release):**
 * Public site: the **MCQ পরীক্ষা** link is removed from the top menu and from the mobile drawer.
 * `smc-site/mcq/index.html` is now only a redirect to `../#exams` (the dashboard Exams page; signed-out visitors get the normal sign-in first). Old links and bookmarks keep working.
 * Dashboard → Exams: the "MCQ পোর্টালে যান" link card is replaced by a "no exam scheduled yet" card until Part 4 adds the real list.
 * The previous student page is kept for reference in `archive/mcq-student-prototype/` (Part 5 ports its exam screen into the dashboard). It is not deployed.
 * Not changed: the admin panel and `admin/mcq/`, all SQL, `mcq/exam-config.js` (now unused), the extra `_redirects` rule set (still no `/mcq` rule).
 * Until Part 4/5 ship, students cannot take an MCQ exam on the site.
* **Next:** Part 2 database (`step47`: public/course audience, scheduled-only), Part 3 admin flow, Part 4 dashboard exam list + countdown, Part 5 exam screen in the dashboard, Part 6 tests.

# v34 - MCQ v5 pages go live: no roll, dashboard sign-in, silent tab-switch auto-submit (`mcq/`, `admin/mcq/`, `mcq/exam-config.js`)
* **What this release is:** the two Supabase-based MCQ pages of v32/v33.3 are replaced by the browser-only **v5** pages (`MCQ_Site__v5_.html` student, `MCQ_Site_Admin__v5_.html` admin). The student page deploys with the main site; the admin page deploys as its own Cloudflare Pages project (`smc-admin.pages.dev`).
* **Rollback copy:** the replaced v33.3 pages are kept untouched in `archive/mcq-live-backup/` (`mcq/index.html`, `admin-mcq/index.html`; steps in its README). The database and `sql/step38`–`step46` were not touched.
* **Part A - swap:** v5 student file → `smc-site/mcq/index.html`; v5 admin file → `smc-site/admin/mcq/index.html`; admin page got `noindex,nofollow`; its back link reads "অ্যাডমিন প্যানেলে ফিরুন" and goes to `../` in the same tab.
* **Part B - Excel import:** `xlsx.full.min.js` (SheetJS 0.18.5, licence in `xlsx.LICENSE.txt`) sits in `admin/mcq/` and the admin page loads it from there (no CDN). `connect-src`, `_redirects`, the admin sidebar link and the public-site link needed no change.
* **Part C - publish bridge:** the admin and student pages are on different sites and share no storage, so settings travel as a file: admin → **পাবলিশ → exam-config.js ডাউনলোড**, then upload that file next to the student page (`smc-site/mcq/exam-config.js`). It defines `window.EXAM_CONFIG` (minutes, negativeMarks, floorZero, shuffleQuestions, shuffleOptions) and, when they apply, `window.EXAM_QUESTIONS` and `window.EXAM_SCHEDULE`. The committed default file equals the student page's built-in defaults (10 minutes, no negative marking), so nothing changes until a new export is uploaded. The `new Function(...)` call in the admin page was removed (blocked by the CSP). A **পাবলিশ** tab was added to the admin menu (undo: remove `,["pub","পাবলিশ","up"]`).
* **Part D - student page behaviour:**
 * Roll and name fields removed (start screen, lobby label, result label); the admin's live-join, results and class-roster screens no longer ask for a roll either (an internal `roll` key remains as a record id and is never shown).
 * On load the page checks for a dashboard sign-in: the main site's Supabase session (same origin, storage key `smc.sb`) confirmed with the `get_my_dashboard` profile call. Signed out, no profile, or a blocked profile → the exam is hidden and "Google দিয়ে লগইন করুন" links to `../#exams`. A network error shows a separate retry state, not the login prompt.
 * Signed in → the dashboard name is shown where the roll label used to be.
 * Tab switching is still counted, but there is no warning popup, banner or other visible sign. Switches 1 and 2 show nothing; the **3rd** submits silently and the normal result screen appears.
* **Security model - read before the first real exam (see `SECURITY_NOTICE.md`):** the v32/v33 server-side exam logic (`start_exam`, `submit_exam`, `exam_review`, answer-key hiding, server timing, autosave, class gating, attempt records, rankings) is **not used** by these pages. Scoring is in the browser; results are not stored on a server; questions and answers in `exam-config.js` / the page are readable by anyone who can load them; the sign-in check is an interface gate, not access control.
* **Docs and version:** README (MCQ section, build tag), `archive/mcq-legacy/RETIRED.md`, `SECURITY_NOTICE.md`, `DEPLOYMENT_CONFIG.md` (§3.4 and smoke tests) and `project workflow docs` (its MCQ rule still said not to deploy a student page) updated. `VERSION` is now `sites_v34-mcq-v5-dashboard-login`; the `SMC_BUILD` tag was changed to it on the site and admin pages and added (one invisible script line) to both MCQ pages so a production check can tell which build is live.
* **Still open (not done in this release):** D9 - screen-by-screen visual comparison of the admin (হোম, প্রশ্ন, লাইভ, ফলাফল, পাবলিশ) against the v5 file on desktop and phone; D10 - decision whether to keep the পাবলিশ tab (currently **kept**; hiding it removes the publish export from the UI).
* **Tests:** `tests/phase5/test_student_sync.mjs`, `test_admin_xlsx.mjs` and the MCQ cases of `test_pages.mjs` target the retired v33.3 MCQ pages (autosave, built-in importer, config guard) and fail against the v5 pages; they were not rewritten here. `./run_tests.sh` stops at the first of them, so it is not a valid release gate for this version.

# v33.4 - Supabase project URL typo (production login outage)
* **Root cause:** the `SMC_CONFIG.url` in all four pages carried a 21-character project ref, `smydddymyqgurntcgnuds`, with a duplicated `y` at index 8. The real ref is 20 characters, `smydddymqgurntcgnuds`. The bad host answered NXDOMAIN from every resolver (Google, Cloudflare, NextDNS, AdGuard, and the authoritative `supabase.co` nameservers), so every REST/Auth call failed at DNS. This is why the admin panel could not log in: both the Google redirect (`/auth/v1/authorize?provider=google`) and the email + password grant (`/auth/v1/token?grant_type=password`) target `SMC_CONFIG.url`.
* **Fix:** corrected the URL in `smc-site/index.html`, `smc-site/admin/index.html`, `smc-site/mcq/index.html`, `smc-site/admin/mcq/index.html` and `DEPLOYMENT_CONFIG.md` (6 occurrences). The embedded anon key already carried the correct `ref` claim, which is what confirmed the typo rather than a missing project.
* **DB:** `step45` and `step46` are now actually applied to project `smydddymqgurntcgnuds` (verified: `mcq_attempts.draft_version` exists, `protect_profile_cls()` + its `profiles` trigger exist, 6 MCQ RPCs present).
* **Google client ID:** no change needed. Supabase's Google provider is enabled with the same `771936724445-…apps.googleusercontent.com` client, and `/auth/v1/authorize?provider=google` returns Google's sign-in page. The copy of the ID in `index.html` is documentation only - the GIS block at ~line 12083 is unreachable because `renderSidebar`-era code nulls `#au-gb.onclick` and re-binds a capture-phase redirect at ~15165.
* **Verified:** all four pages serve `refLen=20` with no typo, `site_settings` reads 200 from the `smc-site-cgr.pages.dev` origin with correct CORS, `mcq_answer_keys` still rejects `anon` with `42501`, and the full suite passes 65/65.

# v33.3 - Fix pass on v33.2 (`sql/step45`, `sql/step46`, `mcq/`, `admin/mcq/`, `_headers`, `index.html`, `tests/phase5/`)
* **SQL split & de-duplication:** `step45_v33_security_hardening.sql` now holds only v33.1 (…, ). The v33.2 half moved to the new `sql/step46_v33_2_exam_integrity.sql`. Before, `start_exam()` and `submit_exam()` were defined twice in one file. **Run order: step45, then step46.** Added a missing `REVOKE` on the `protect_profile_cls()` trigger function.
* **Catalog vs start_exam:** `get_mcq_catalog()` now uses the same strict class rule as `start_exam()` / `exams_read` (a student with an empty class no longer sees exams that `start_exam()` then refuses).
* **Late taps:** `submit_exam()` accepts answers for 3 s after the deadline (network latency). Saved answers still win over submitted ones, and `late` is still reported.
* **Autosave honesty:** a `stale_draft` reply is no longer shown as "saved ✓". The page resends with a version above the server's (max 3 tries) and shows an error state if it still can't save.
* **Admin MCQ guard:** `?demo=1` / `#demo=1` no longer bypass the missing-config guard on a live host (only localhost / 127.0.0.1 / 0.0.0.0 / *.local / *.test / file://).
* **XLSX importer:** a self-closing empty `<row/>` no longer swallows the next row; trailing blank formatted rows no longer count towards the 1000-question limit (raw-row cap raised to 20 000, the 1000-question limit stays in `mqRowsToQuestions`).
* **Headers:** the `/mcq/*` rule no longer repeats a full CSP host list; it only adds `frame-src 'none'; frame-ancestors 'none'` on top of the `/*` policy, so the two cannot drift apart.
* **More XSS escaping (main site):** global `smcEsc()`; applied to search results, the custom `<select>` picker, book categories and the payment-method strip.
* **Versioning:** one `VERSION` file; tests compare all 4 page build tags against it. Build tag is now `sites_v33.3-audit-fixes`.
* **Tests (`tests/phase5/`, run by `run_tests.sh`):** media-sign handler run with stubs (12 checks), student autosave logic (11), admin XLSX importer incl. zip-bomb / size / sheet-order / row-limit fixtures (9), page checks - all inline scripts parse, config check, escape helper, admin guard (23), SQL + headers + version static checks (33). Fake `check(True, …)` assertions in `check_cutover.py` replaced with real ones.
* **Not covered here:** the SQL is checked structurally but NOT executed (no Postgres in the test environment) and the Chromium E2E section needs selenium + Chrome. Run step45 + step46 on a staging Supabase project and `./run_tests.sh` on a machine with Chrome before going live.

# v33 - Zero-Trust Security & Reliability Hardening (`sql/step45_v33_security_hardening.sql`, `media-sign`, `smc-site/`)
* **(MCQ Class Eligibility):** Added `sql/step45_v33_security_hardening.sql` with `protect_profile_cls` trigger (prevents students from changing `profiles.cls` after onboarding), class-scoped `exams_read` RLS, and server-side class verification inside `start_exam()`.
* **(Stored XSS):** Escaped all `SMC_BATCHES` and `smcBatchIcon()` interpolations in `smc-site/index.html`.
* **(Coupon Race):** Hardened `redeem_coupon()` in `sql/step45_v33_security_hardening.sql` with `FOR UPDATE` row locking, advisory locking, and `per_user` limit enforcement.
* **& (Media-Sign CORS & Pinning):** Added `Access-Control-Allow-Methods: POST, OPTIONS` and pinned `@supabase/supabase-js@2.49.1` in `supabase/functions/media-sign/index.ts`.
* **(Placeholder Config Detection):** Unified `isSupabaseConfigured()` across all 4 HTML entry points to reject placeholder `YOUR-PROJECT-REF` / `YOUR_SUPABASE_ANON_KEY` values and hard-fail on unconfigured production hosts.
* **(Strict Exam Deadline):** Updated `submit_exam()` in `sql/step45_v33_security_hardening.sql` to reject newly submitted answers past `mcq_deadline(e, a)`.
* **, , , , ** Added visible autosave status + retry + `sessionStorage` draft recovery in `smc-site/mcq/index.html`; added 10 MB / 20 MB / 50k limits and `xl/workbook.xml` sheet resolution in `smc-site/admin/mcq/index.html`; added full `/*` CSP response headers in `_headers`.

# v32 - MCQ Admin & Student Portal connected to Supabase (`admin/mcq/`, `mcq/`, `index.html`, `_headers`)
* **Phase 1 - MCQ Admin (`smc-site/admin/mcq/index.html`):**
 * Connected to the real admin session (`sessionStorage.smc_admin_sess`) and verified on load via `admin_whoami()`. Unauthenticated visitors on a configured host are redirected to `../` (the main admin login).
 * Replaced all `localStorage` (`imp_*` / `impd_*`) storage and the client-side password gate with live Supabase REST & `step38_mcq_v2.sql` RPCs (`mcq_classes`, `mcq_subjects`, `mcq_exams`, `admin_save_question`, `admin_import_questions`, `admin_exam_results`, `admin_exam_question_stats`, `admin_regrade_exam`, `admin_live_start`, `admin_live_end`, `admin_live_reset`, `admin_list_students`).
 * Removed external SheetJS CDN (`cdnjs.cloudflare.com`) and `new Function(...)`; embedded a zero-dependency in-browser `.xlsx` (ZIP + `DecompressionStream`) and `.csv` parser (`MQ-PURE`), plus a strict Content-Security-Policy (`script-src 'self' 'unsafe-inline'`).
* **Phase 2 - Student MCQ Portal (`smc-site/mcq/index.html`):**
 * Replaced the v31 HTML redirect with the archived student portal UI connected to the main site's Google session (`smc.sb` / `smc.s`) and student profile (`get_my_dashboard()`).
 * Unauthenticated direct visitors to `/mcq/` see a login gate directing them to sign in with Google on the main site.
 * Deleted all hardcoded questions, answer keys, and in-browser grading. Wired to `get_mcq_catalog`, `start_exam`, `save_exam_progress`, `submit_exam`, `log_exam_warning`, `live_exam_status`, `exam_ranking`, and `exam_review`.
* **Phase 3 - Main Site Link-up (`smc-site/index.html`):**
 * Restored the `"MCQ পরীক্ষা"` link (`href="mcq/"`) in the main header navigation (`nav.tn`), mobile drawer (`#dr`), and Student Dashboard → Public Exams (`pgEx`).
 * Bumped `window.SMC_BUILD` to `sites_v32-mcq-connected` across all four HTML entry points.
* **Phase 4 - Headers, Edge Function CORS & E2E Test Suite (`_headers`, `admin/_headers`, `tests/phase4/check_cutover.py`):**
 * Added `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Strict-Transport-Security`, and `/mcq/*` CSP headers to both `_headers` files.
 * Added `ALLOWED_ORIGIN` support to `supabase/functions/media-sign/index.ts`.
 * Expanded `tests/phase4/check_cutover.py` to 51 automated checks including Node.js `.xlsx`/`.csv` parser tests and headless Chromium E2E smoke tests.

# v31 - archive MCQ admin in the panel's sidebar; client MCQ gone (`index.html`, `admin/index.html`, `admin/mcq/`, `mcq/`)
* **Fix (v30 regression): the sidebar link "এক্সাম (MCQ)" never appeared.** v30 added it inside the `renderSidebar()` loop on a group change that can never happen (every module after "কনটেন্ট" is `more` or `hidden`). It is now appended after the loop, as the last item of the "কনটেন্ট" group (also on the phone drawer), and ⌘K → "MCQ" finds it too.
* **Fix:** the archived MCQ admin's `../` link was labelled "পরীক্ষা পেজ খুলুন" and opened the *main admin panel* in a new tab. It is now "অ্যাডমিন প্যানেলে ফিরুন" (same tab). `noindex` added to the page. No other change to the archived admin.
* **Fix:** the build tag was left at `sites_v29-flow-fixes`; it is now `sites_v31-legacy-swap` on both pages (neutral name on purpose: the client page must not contain "mcq").
* **Tests (v30 left them red):** `tests/phase4/check_cutover.py` rewritten for the new layout (37 checks, incl. a real-browser check that the sidebar link is visible, opens `admin/mcq/` and has a way back; `/mcq/` on the site redirects; client page has no "mcq" at all). `run_tests.sh` now runs only that. Tests of deleted code (`phase2/test.js`, `phase3/test_pure.js`, fixtures) moved to `archive/mcq-legacy/retired-tests/`; `tests/phase3/e2e_admin.py` kept only as the shared harness of `ui_*.py`.
* **Docs:** README, project workflow docs (it said "never restore `mcq/`"), DEPLOYMENT_CONFIG.md (admin upload list now includes `mcq/`), SECURITY_NOTICE.md (new section: the MCQ admin has no login and loads SheetJS from a CDN), project workflow docs, `archive/mcq-legacy/RETIRED.md`.

# v30 - MCQ moved out of the main pages
* Removed the in-panel Exam Portal (MODULE 7b) from `admin/index.html`, and the MCQ runner / CSS / header link / state from the client `index.html`.
* Restored `archive/mcq-legacy/admin/index.html` as `smc-site/admin/mcq/index.html`; added `smc-site/mcq/index.html` (HTML redirect to the site, student half not live). Dropped the `/mcq` `_redirects` rules so the HTML files are served.

# v29 - fixes for the payment/order split and MCQ class sync (step42 + both pages)
* **`sql/step42_v3_flow_fixes.sql` (run after step41):**
 * `protect_order_payment_fields` now checks the caller role (`current_user in (anon, authenticated)`) instead of `auth.uid()`. Before, it also blocked the SECURITY DEFINER `gw_submit_payment`, so no student could submit a payment.
 * `create_book_order`: manual-TrxID orders (gateway off/failed) start as `submitted`; `admin_update_book_order` handles `p_pay_verified` again (it was silently ignored), so these orders can be marked paid and confirmed.
 * `create_course_order__core`: a free-coupon order no longer replaces a pending order whose payment is `submitted`/`paid`.
 * `log_exam_warning`: logs + flags only; the client submits the real answers (server auto-submit graded a stale draft and raced `submit_exam`).
 * `book_orders.user_id` added; `create_book_order` stores the signed-in owner and `get_my_dashboard` matches book orders by owner (guest / older orders with no owner are still matched by phone, because guests have no account).
 * Removed the `mcq_classes -> batches` trigger (inserted `'mcq-…'` text into the uuid `batches.id`, so adding an MCQ class failed, and it would have published junk batches). `batches -> mcq_classes` sync stays.
* **Site:** MCQ list re-renders only the cards (search box keeps focus / Bengali IME composition); exams more than "pre-start minutes" away show a disabled "এখনো শুরু হয়নি" button again; invoice window has a mobile viewport.
* **Admin:** Payments/Orders card grids use `minmax(min(100%,…))` (precautionary hardening for very narrow screens; the v2 grid was not shown to overflow in a 320px test).
* Tests: repo test paths fixed after the restructure; `_tests_step39` repaired (profile fields, coupon row, role); new `_tests_step42`. Build tag `sites_v29-flow-fixes`.

# v28 - MCQ Phase 4: cutover (site + admin + docs)
* Removed `smc-site/mcq/` and `smc-site/admin/mcq/` (the localStorage prototype) from the deploy. The repo-root `mcq/` stays as reference only.
* Public header "MCQ পরীক্ষা" now opens `#exams` (guest -> Google sign-in -> Public Exams). Removed the duplicate MCQ links from the student dashboard menu and the admin sidebar.
* `/mcq` and `/mcq/*` redirect (site `_redirects`, new `admin/_redirects`). README and `mcq/RETIRED.md` updated; build tag `sites_v28-mcq-cutover` on both pages.
* New `PHASE4_MCQ_CUTOVER.md` (staging-first order, verification SQL, smoke tests, rollback, security status) and `tests_mcq_phase4/check_cutover.py` (26 checks).

# v27 - MCQ Phase 3: admin Exam Portal on the step38 engine (`smc-site/admin/index.html` only)
* **Needs `sql/step38_mcq_v2.sql` run first.** Without it the portal shows "আগে sql/step38_mcq_v2.sql চালান" instead of failing silently.
* Exam editor: type (scheduled / live), class, subject, topic, duration, attempts, negative marking, waiting-room minutes, start/end window, review mode (never / after submit / after end), shuffle questions, shuffle options, "score never below 0". New exams are always saved as drafts.
* Question bank: 2–6 options, correct-answer radio, explanation, topic, position. Saves through `admin_save_question` (question + key in one transaction). Answer keys are only read by an admin session.
* Excel / CSV import (`admin_import_questions`, all-or-nothing, max 1000): preview, per-row errors by spreadsheet row number, sample CSV download. `.xlsx` is read in the browser with the built-in DecompressionStream, so **no third-party script and no CSP change** (the admin CSP stays `script-src 'self'`). `.xls` is not supported (message tells the admin to re-save).
* Live exams: Start / End / Reset controls (`admin_live_*`) with a countdown; Start is disabled for drafts and empty exams.
* Results: `admin_exam_results` (name, class/roll from the roster, score, correct/wrong/skipped, time, tab-switch warnings, auto-closed), per-question analysis, CSV export (UTF-8 BOM, formula-injection guard), re-grade with confirmation.
* Class and subject manager (`mcq_classes`, `mcq_subjects`) feeding the editor's suggestions; class filter chips on the exam list.
* Server errors translated to Bengali (publish guard, FK on delete, constraint range, missing step38).
* Fixes: start/end times were shown in UTC inside the editor (now the admin's local time); opening `#exams` directly showed "no session" until refresh; exam cache is cleared on logout.
* Removed from the list: the per-exam attempt count and average (the old 500-row cap made them wrong) - see the results sheet instead.
* Tests: `tests_mcq_phase3/` - `node test_pure.js` (20 parser checks on real .xlsx/.csv) and `python3 e2e_admin.py` (67 checks, real page in Chromium against a stateful fake Supabase). Build tag `sites_v27-mcq-phase3`.

# v26 - MCQ Phase 2: student runner on the step38 engine (`smc-site/index.html` only)
* **Needs `sql/step38_mcq_v2.sql` run first** (the page still opens against the older step7 functions, but live exams, the waiting room, autosave, tab-switch logging and review need step38).
* Dashboard → Public Exams now reads `get_mcq_catalog()` (upcoming, live and recently ended exams, with the student's attempt count) instead of only the exams open right now. Cards show type (MCQ / LIVE), class/subject/topic, state badge, and a button that matches the state.
* New rules screen before an attempt is used; `start_exam` runs only after the student confirms.
* Waiting room: scheduled exams count down on server time and start by themselves at zero; live exams poll `live_exam_status` every 3 s and join when the teacher starts. Changing the device clock gains nothing: the server still decides.
* Runner: option shuffle (fixed per attempt, answers always sent as the ORIGINAL option index), autosave to `save_exam_progress` (1.5 s after a tap, on tab-hide, on close), resume from the saved draft, tap a chosen option again to clear it, confirm step with the unanswered count, retry on network failure when submitting.
* Anti-cheat: each tab/app switch is logged with `log_exam_warning`; the 3rd submits the exam. The server count is honoured after a refresh. Copy / paste / long-press menu are blocked inside the exam sheet.
* Result screen shows score, correct, wrong, skipped, total and the top 10. "উত্তর ও ব্যাখ্যা দেখুন" (and a button on each past result) calls `exam_review`; the server releases answers and explanations only when no retry can profit from them.
* All question, option, explanation and name text is HTML-escaped.
* Tests: `tests_mcq_phase2/test.js` (jsdom, 48 checks; `npm i jsdom`, then `node test.js`). Build tag `sites_v26-mcq-phase2`.

# v24.1 - admin panel UI polish (UI only)
* `smc-site/admin/index.html` only. The UI polish from the standalone demo (`SMC_Admin_Panel_Polished.html`) is applied to the live panel - visual/markup changes only; every data path (Supabase `api()` fetch, ImgBB upload + key prompt, settings key field, gateway RPC flow) is untouched.
* Sheet polish v9/v9.1: every edit/add/confirm sheet gets one rhythm - sticky sheet header, 48px fields, required-star labels, long "(…)" label hints split into a quiet second line, paired number/date fields on phones, and a docked save bar that no longer overlaps content.
* Course & book editors get section dividers (`.f-sec`): মূল তথ্য / ব্যানার / মূল্য ও কোর্স তথ্য / ছবি ও বিবরণ and কভার / বইয়ের তথ্য / মূল্য ও স্টক / বিবরণ.
* Settings: gateway "পেমেন্ট মাধ্যম চালু" checkboxes become tap-friendly pill cards (`.chk-pill`), test-mode checkbox becomes a real switch row (`.sw-row`), hints become note cards (`.set-note`), card headers restyled.
* Orders rows: the round verify button now carries its label ("অনুমোদন"); MCQ demo fallback gets a proper empty state; global polish (focus rings, tap targets, reduced-motion, back-to-top placement, odd-grid full-width rule).
* Build tag bumped to `sites_v24_1-admin-ui-polish` . See `PATCH_v24_1_ADMIN_UI_NOTES.md`.

# v22 - gateway hardening + one-file DB repair
* `sql/step37_gateway_repair.sql`: ONE idempotent file that brings any DB to the correct gateway state (step36 origin rule + step25 owner-only intents + step23 submit locks + step25 admin sync + all EXECUTE grants + `demo=false`).
* `gw_get_intent` reports `already_submitted` before anything else - a TrxID waiting for review can never show "link is not valid".
* The bare `#pay` visit gets the friendly title "পেমেন্ট শুরু হয় স্টোর থেকে" instead of "This payment link is not valid".
* An `http://` store gets its own diagnosis everywhere (checkout toast + payment page reason): "নিরাপদ পেমেন্টের জন্য সাইটটি https দিয়ে চালু করতে হবে - SSL চালু করুন" - the previous message wrongly blamed the gateway settings.
* `open()` closes a still-open overlay silently (no stale cancel callback stacking the "payment incomplete" sheet under the new gateway).
* See `PATCH_v22_NOTES.md`.

# v21 - payment gateway + course checkout fixes
* Gateway now opens for course orders (student token is sent to `gw_create_intent`; it was anonymous → `order_not_found` → silent "waiting for admin").
* Payment page RPC parameter names fixed (`gw_get_intent(p_ref, p_amount)`, `gw_submit_payment(p_payload)`) - fixes "payment link is not valid / could not load".
* `sql/step36_gateway_origin_fix.sql`: origin check normalised (host-only, lower-case, no www) and no longer locks a fresh install out.
* Submit/cancel return to the store without loading a second copy of the site in the overlay.
* Closing the payment page shows "পেমেন্ট সম্পূর্ণ হয়নি" + retry, not "waiting for admin approval"; gateway errors are shown, not hidden.
* Old course-checkout UI removed (method tiles, `.pm` CSS/handlers, fake-order path, dead dashboard `buyc` branch).
* Admin: allowed-origin field trims `/` and capitals; hint text corrected. See `PATCH_v21_NOTES.md`.

## v20 - images, banners, classes, footer
See `PATCH_v20_NOTES.md` (course banner images on site + dashboard, admin upload key flow, teacher photos, hardcoded book classes removed, footer rebuilt).

# Changelog

## v19 - classes from admin + full conditional UI (sites_v19-classes-control)

- Batches are the single source for every "ক্লাস / ব্যাচ" dropdown, chip row, drawer submenu and filter - the hardcoded SSC/HSC lists are gone (`window.SMC_BATCHES` starts empty, filled from `get_public_site().batches`).
- Admin course editor: batch dropdown from the batches table (batch_id), `cat`/`cat_key` derived - no more banner-vs-card class contradiction; dynamic filter tabs; "ব্যাচ ম্যানেজ" quick button; dynamic defaults everywhere (books category + student/exam class as datalist suggestions).
- Footer renders only what is configured: social icons hide individually (and the whole block when none), the payment strip is built from gw_settings + pub.payment (no more hardcoded "coming soon"), the FAB hides with no targets, the About sample quote hides until set.
- Dead password-form markup removed from the HTML (the v18 runtime deletion is now permanent); demo mode logs in through the Google button.
- Admin lock screen: email + password sign-in / first-time sign-up / forgot-password, next to Google. New `sql/step34_admin_email_login.sql` allow-lists admin e-mails server-side while the public site stays Google-only.

## sites_v18.1 - "config wired + session-restore fix" (2026-11-11) - `index.html` + `admin/index.html` (no SQL change)

* **The real Supabase project is wired in.** `window.SMC_CONFIG` now carries `https://your-project.supabase.co` + its anon/publishable key in BOTH `index.html` and `admin/index.html` (`<head>`, line) - the package runs live as uploaded. The key was verified before pasting: the JWT decodes to `ref = your-project`, `role = anon`, exp 2036 (matches the URL; never the service_role key). `GOOGLE_CLIENT_ID = your-google-client-id.apps.googleusercontent.com` is embedded in `index.html` (reference/GIS fallback; the sign-in itself stays on the Supabase redirect, so the ID + secret still live in the dashboard).
* **Session-restoration fix (v18.1).** On a reload with a dashboard hash, the init-time `pfRoute()` ran before the async session restore finished, saw `user == null`, opened the login sheet and stored a continuation - so a signed-in student was left staring at the Google button after every reload. The restore-success path now replays that continuation (same code path as the "এগিয়ে যান" button) or simply closes the sheet: a signed-in reload lands straight back on the dashboard, no re-sign-in. Verified in a mock-Supabase browser run.
* No SQL changed - step29/step30 are untouched and re-tested green (20/20 on embedded PostgreSQL).
* Build strings unchanged: `sites_v18-google-only` / `sites_v18-google-only-admin` (console check in the docs still applies).

## sites_v18 - "Google-only lockdown" (2026-11-11) - Google OAuth is the ONLY auth method, for students AND admins - `index.html` + `admin/index.html` + `sql/step30_google_only_lockdown.sql`

* **The admin panel signs in with Google now.** The lock screen's e-mail + password form is a single "Google দিয়ে প্রবেশ করুন" button. After the OAuth redirect the panel calls the new `admin_whoami()` RPC and unlocks only when the SERVER confirms `profiles.role = 'admin'` - the old client-side role check is gone, and a non-admin Google session is logged out again with "এই Google অ্যাকাউন্টে অ্যাডমিন অনুমতি নেই". The panel re-verifies the role on every reload (session now survives reloads in `sessionStorage`) and after every idle lock. Add the admin page URL to Supabase → Auth → Redirect URLs.
* **No password account can exist any more.** step30's `google_only_signup` trigger is default-deny: only `provider = 'google'` can create a row in `auth.users` (v17 still let anonymous and any other provider through). Combined with the Email provider + anonymous sign-ins switched OFF in the dashboard, password grant / sign-up / reset / e-mail-OTP endpoints have nothing to work with.
* **Legacy password machinery removed.** Site: the password login, sign-up and forgot-password handlers and forms, the e-mail code sheet (`/auth/v1/verify`/`resend`), the password-change flow and the profile e-mail-change branch are deleted; the login sheet (and the local demo) shows only the Google button + the onboarding form. DB: `login_email()` and `login_throttle` are dropped.
* **Admins are created by promotion, not by passwords.** Sign in once with Google, then `update public.profiles set role='admin' where email='…'` from the SQL editor - step30 also fixes `protect_role`, which since v17 accidentally blocked even the SQL editor from changing roles.
* Build strings: `sites_v18-google-only` / `sites_v18-google-only-admin`. Setup + test checklist: `GOOGLE_ONLY_SETUP.md`, details in `PATCH_v18_GOOGLE_ONLY_NOTES.md`.

## sites_v17.2 - "CMS complete" (2026-11-11) - the last hardcoded content is now admin-managed - `index.html` + `admin/index.html` (no SQL needed)

* **Privacy / Terms / Refund pages are editable content.** Admin → Website Content gains three cards (প্রাইভেসি পলিসি, শর্তাবলি, রিফান্ড পলিসি). The text is stored in `site_settings` (`pub.privacy` / `pub.terms` / `pub.refund`, one paragraph per line), travels to the site inside `get_public_site().settings`, and replaces the old hard-coded one-liners in the policy sheets. Until the admin fills them, the previous default texts still show (never a blank page).
* **The footer policy links work now.** "Privacy Policy / Terms & Conditions / Refund Policy" in the footer were dead `#top` anchors whose pages were only reachable by typing "Privacy" into the chatbot; each link now opens its real policy sheet.
* **App-store badges stop lying.** The footer "অ্যাপ ডাউনলোড" block used to show two dead `#top` buttons even when no store URL was configured; the badges (and their heading) stay hidden until Admin → Website Settings has a real App Store / Google Play URL, exactly like the social links already did.
* **Chatbot texts are CMS-managed.** The welcome message ("আসসালামু আলাইকুম! …") and the unknown-question fallback ("ধন্যবাদ! আমাদের প্রতিনিধি …") were hard-coded in two places each; they are now fields on the existing chatbot Q&A page (কুপন ও নোটিশ → সাপোর্ট চ্যাটবট), saved as `pub.chat_welcome` / `pub.chat_fallback` and synced the same way as the Q&A list. Empty field = the previous default text.
* Build strings: `sites_v17.2-cms-complete` / `sites_v17.2-cms-complete-admin`.

## sites_v17 - "Google-only + mandatory onboarding" (2026-11-11) - `index.html`, `sql/step29_google_only_onboarding.sql`

* **Login is "Continue with Google" only.** The password form, sign-up, forgot/change-password, e-mail code sheet and demo login are removed from the sheet (`#register` / `#forgot` now open the login sheet). The fake Google branch (it logged in as `student@gmail.com`) is gone. Sign-in is a Supabase redirect (`/auth/v1/authorize?provider=google`) because the page CSP blocks Google's popup script; the session is read back from the URL fragment on return.
* **Mandatory onboarding.** After Google, a student without `profiles.onboarded_at` is locked on the existing complete-profile form: name, phone, division, district (Jela) and class are all required; e-mail is the verified Google e-mail and is read-only. The sheet cannot be closed, the back button is hidden and `pfOpen` / `pfGo` / `pfRoute` do nothing until it is submitted. A "use another Google account" link signs out.
* **Server-side enforcement (step29).** `complete_onboarding()` validates every field and is the only way to set `onboarded_at` (a trigger reverts any direct PATCH). `get_my_curriculum()` and `create_course_order()` refuse students who have not finished. New e-mail/phone sign-ups are rejected at the database; `login_email()` is revoked. Students whose profile is already complete, and all admins, are backfilled as onboarded.
* **Audit fixes in the same release:** the password-change card is removed from the dashboard profile page and the e-mail field is always read-only; class and division can no longer be cleared there (and a database trigger refuses blanking any required field once onboarded). The terms / privacy checkbox from the old sign-up form is now a required checkbox on the onboarding form, stored as `profiles.terms_accepted_at`. Admin → Students shows "প্রোফাইল বাকি" for students who have not finished onboarding (`admin_list_students` now returns `onboarded`).
* **Left in place on purpose:** the old password/sign-up JavaScript is now dead code (its forms no longer exist) and `GOOGLE_CLIENT_ID` is no longer used. The admin panel keeps its own e-mail + password login, so the Supabase Email provider must stay ON.

## sites_v16.5 - "publish lockdown" (2026-11-11) - MCQ goes live, payment methods locked, audit blockers closed - `index.html` + `admin/index.html` + new `sql/step28_v16_5_publish_lockdown.sql`

**1. MCQ platform is now 100 % functional on the step7 server engine** (the orphaned `mcq/` localStorage demo app is removed from the deploy - see `mcq/RETIRED.md`):
* **Student side (main site):** Dashboard → Public Exams lists published, in-window MCQ exams from `get_public_site()` (new `mcq_exams` key). "পরীক্ষা দিন" runs a real attempt: `start_exam` (questions + server timer), countdown clock + question dots + options UI, `submit_exam` (server-side grading with negative marking and 30 s late-answer grace), result view with `exam_ranking` top-10 and `my_exam_results` history. Login-gated; demo mode shows an honest notice. Ad-hoc exam entries are now a clean external-link button only (sample link placeholder), fed by the existing Student-Dashboard exam manager.
* **Admin side (Exam Portal rebuilt, A-02/A-03):** the dead demo portal (fabricated attempts 412/538/318, saved nowhere) is replaced by a server-backed portal - MCQ exam CRUD (title, class, timer minutes, max attempts, negative marking, publish toggle, start/end window), a per-exam **question bank** (4 options + correct answer → `mcq_questions` + `mcq_answer_keys`, students can never read answers), and **student result tracking** (per-exam attempts with name, score, correct/wrong, seconds). Deleting an exam now cascades to its attempts (step28). The external-link exam manager (Student Dashboard tab) is unchanged.
* **Timer & integrity:** duration is set per exam and enforced twice - the client clock and `submit_exam`'s server check ignore answers submitted after the deadline.

**2. Payment methods locked down:**
* **Card is fully purged** (C-03): removed from the buy sheet, the `.pm` CSS, the demo fallback order method, and the server - `create_course_order()` (step28) now accepts ONLY `bKash`/`Nagad`/`Rocket`. Book orders: `book_orders_method_check` tightened to `('COD','bKash','Nagad','Rocket')`.
* **Binance is retired** from the admin gateway settings (UID/rate/checkbox fields removed) and from the `#pay` page method list - courses are bKash/Nagad/Rocket via the gateway, books are COD + manual bKash/Nagad/Rocket, nothing else.
* **Footer lockdown (C-10 + C-03):** the decorative VISA/Master/Amex badges are gone; the strip shows only bKash/Nagad/Rocket, and the "payments now live" note flips per-method - only for methods that are enabled AND have a real number (`paintNote()` no longer flips unconditionally).
* **C-04:** when the gateway is on but no method is preselected, the pending order now uses the first *actually enabled* method (never a hard-coded "bKash" while disabled); if no method is available the sheet blocks submit with a clear message instead of creating an unpayable order.
* **B-02:** step28 seeds the `pub.payment` settings row (book checkout's manual "Send Money" numbers) from the gateway numbers.

**3. Audit blockers & dead controls:**
* **A-01 (BLOCKER):** admin CSP `connect-src` now includes `https://api.imgbb.com` - image uploads (course banners, teacher photos, avatars, book covers) work again on the deployed panel.
* **B-01:** real book covers end-to-end - `books.cover` column (step28), `get_public_site` returns it, the admin books mapping persists it, and the public book cards/PDP render the image (gradient fallback when no cover).
* **B-03:** no more fabricated proof - new-book defaults are rating 0 / reviews 0 / stock 0 / empty author & tag; publishing no longer silently sets stock=100; the public site renders the rating row only when a real rating exists.
* **B-04:** the stale "coming soon" payment copy is gone from the book PDP trust row, the delivery accordion and the home how-it-works steps - replaced with the real methods (COD + bKash/Nagad/Rocket).
* **A-04:** the curriculum "modules" editor is removed (it silently discarded its data on live); the Bundles editor stays, and the public outline keeps coming from the Course Builder's subjects/chapters.
* **A-05:** the dead Google OAuth client-ID field is removed from Website Settings (it was never persisted server-side and the site never read it).
* **PC-3:** chatbot quick-reply buttons now pass answers through the same `fillPh()` sanitiser as typed messages - the fake `017XXXXXXXXX` number can never leak.
* **PC-4:** the floating contact menu no longer ships hard-coded `t.me/ShafikMathCare` / `facebook.com/ShafikMathCare` links - Telegram/Facebook FABs appear only when a real URL is set in Admin → Website Settings.
* **C-01:** step28 ships the `gw_settings.origins` configuration template - run it (with your real domain) before the first checkout.
* `SMC_BUILD` = `sites_v16.5-publish-lockdown` / `sites_v16.5-publish-lockdown-admin`.

## sites_v16.4 - Part A "dead controls" fixes (2026-11-10) - `index.html` + `admin/index.html` + new `sql/step27_part_a_dead_controls.sql`

Seven admin controls that previously saved but never reached the site (audit Part A; exam-portal item intentionally not included):

* **A1 - Delivery charges now really work.** Admin → Website Settings → বই ডেলিভারি (ঢাকার ভেতরে/বাইরে ৳) saves to the server (`pub.contact.shipInside` / `shipOutside`) - not just the browser. The book checkout reads them via `get_public_site` (30 s cache), the book-detail accordion shows the same numbers, and SQL `create_book_order()` (redefined in step27) prices shipping from the same keys with a ৳60/৳120 fallback. ৳0 is a valid value (free delivery).
* **A2 - Teacher photos render.** The public teachers strip (home) and About page now show the uploaded `avatar_url` photo inside the circle (https URLs only; letter fallback, `object-fit:cover` CSS added). The `get_public_site` RPC already returned the field - the site just ignored it.
* **A3 - Hero CTA labels editable.** New inputs "হিরো বাটন ১/২" in Website Settings → saved into `pub.home.ctaPrimary` / `ctaSecondary` (previously read from the DB but with no input field).
* **A4 - All social links editable.** New inputs for Instagram, TikTok, App Store, Google Play and Telegram in Website Settings → saved into `pub.contact` (previously loaded from the DB but with no input fields; the admin even deleted the Telegram key on every load). The site's Facebook FAB now also hides when the Facebook setting is explicitly emptied (matching the Telegram behaviour).
* **A6 - "প্রকাশ হলে জানাও" stores the number for real.** New `book_waitlist` table + `join_book_waitlist()` RPC (step27): phone validation, 5-per-10-minutes anti-spam, duplicate-safe, increments `books.waitlist`. The sheet no longer shows "ডেমো পেজ - নম্বর সংরক্ষণ করা হবে না" on a live site (demo mode keeps the local fake success) and shows "আগেই জানিয়েছেন" for duplicates. Admin → বইসমূহ → new "ওয়েটলিস্ট" button lists every number grouped by book with copy-all + CSV export.
* **A7 - Legacy demo book-order sheet removed.** The old in-page detail sheet and the COD-only quick-order sheet (with "ডেমো পেজ - আসল অর্ডার নেওয়া হবে না") plus the phantom `bkRec()` order-history recorder are deleted; every book card click opens the real book page and "এখনই কিনুন" places a real `create_book_order` order.
* **Deploy:** run `sql/step27_part_a_dead_controls.sql` once in Supabase (after step26, safe to re-run), then upload both HTML files. Verify: `SMC_BUILD` prints `sites_v16.4-dead-controls` on both pages.

## sites_v16.3 - UI quick fixes (2026-11-10) - only `smc-site/index.html` changed; no SQL, no admin change, logo untouched

* Contact button (`.fab`) is hidden on login/register/forgot, checkout and the `#pay` page, so it no longer covers the password eye, "remember me" or payment fields.
* Touch targets: header/menu/search/avatar buttons, hero, course and book buttons, tabs, login form fields, footer links and contact lines are now at least 44px. The logo, "পুরো রুটিন" link and sheet close (X) keep their look and only get a larger invisible tap area.
* Text floor: 105 CSS font sizes raised (13px for reading text, 12px for badges and chips). Logo text and cover art are unchanged.
* Footer: Upay / DBBL / City logos removed (no such payment method exists). VISA / Master / Amex stay because the course checkout still offers "Card" - remove them too if Card is not operational. App Store / Google Play badges now show only when a real URL is set in `EXT`.
* Scroll reveal safety net: sections skipped by jump links or fast scrolling, the page bottom, and printing are always shown.
* `SMC_BUILD` = `sites_v16.3-ui-quickfix`.

## sites_v16 - বাকি সব ফাইন্ডিংস ফিক্স (2026-11-10)

v15 যে ৭টি Critical ফাইন্ডিং ফিক্স করেছিল (..04, , , ), এই সংস্করণে অডিটের বাকি সব সমস্যা
(exam-সংক্রান্ত / / বাদে) ফিক্স করা হয়েছে। নতুন SQL প্যাচ: **sql/step25_scale_and_fixes.sql**
(একবার চালান, safe to re-run)। বিস্তারিত: `SMC_Audit_Report_v16.txt`।

ডাটাবেজ (step25): হট-পাথ ইনডেক্স · intent অ্যাটমিক + মালিকানা · demo ডিফল্ট false ·
fx/origins CHECK · ব্যর্থ অর্ডারে কুপন ফেরত (orders.coupon_code) · বইয়ের স্টক সফট-রিজার্ভ ·
admin_list_students(p_limit,p_offset,p_search) · gw_*/book_orders/coupons অডিট ট্রিগার + আর্কাইভ ফাংশন ·
create_free_enrollment · ভেরিফাইতে আসল মাধ্যম রেকর্ড · -এর জন্য gw_admin_payments(p_status) + verifier।
(hotfix, v16.1) enrollments.source CHECK-এ 'free' যোগ - আগে create_free_enrollment রানটাইমে constraint violation দিত (step25 §9-এ ফিক্স; লোকাল Postgres-এ ৩৪টি…সব step চালিয়ে যাচাই)।

সাইট (index.html): single-flight refresh · লোকাল ব্রেক · already_submitted = সাফল্য ·
TrxID আর URL-এ নেই · /ডেমো শুধু সত্যিকারের ডেমো পরিবেশে · স্টেল pend ৬০ সেকেন্ডে ·
এস্কেপ-ব্যতিক্রম · ৩s লুপ ১৫s · og/twitter/canonical · MATH10 বিজ্ঞাপন সেটিংস-চালিত ·
ShopZone/ওয়ালেট কপি পরিষ্কার · শিট ফোকাস-ট্র্যাপ · গেটওয়েতে বাংলা সংখ্যা · expired
নির্দেশনা · ৳০ কোর্সে সরাসরি ভর্তি · বেস৬৪ ছবি assets/-এ (৮৪৩KB → ৬৩৬KB) · চেকআউট ৩০s ক্যাশ ·
touch_streak সমান্তরাল।

অ্যাডমিন (admin/index.html): ক্লিকজ্যাকিং গার্ড · সেটিংস ভ্যালিডেশন · CSS-ইনজেকশন গার্ড ·
কনফার্মেশন + ভেরিফায়ার দেখানো · পেজিনেশন + সার্ভার-সার্চ (অর্ডার/বই/শিক্ষার্থী) + গেটওয়ে ফিল্টার ·
ডিবাউন্স · স্ট্যাটাস কনফার্ম · CSV গার্ড · অর্ডার ডিলিট বন্ধ · সেভ-সংঘর্ষ সতর্কতা ·
নোটিশ/আনলক +০৬:০০ · পোলিং ৩০s।

## Demo purchases reach the admin orders table (2026-11-10)
- Demo mode only: a course or book purchase made on the site (gateway or plain) now also writes the order (id, course / book, student name, phone, address, amount, method) into the shared demo store, so the admin demo shows it in "অর্ডার ও পেমেন্ট" as a pending order. Live sites are unchanged - orders already live in the database. See admin/CHANGELOG.md for the gateway card and verify → approve changes (sql/step22).

## Demo behaves like live
- Demo gateway uses a shared browser store (localStorage key smc.demo.gw), read by the site and written/read by the admin on the same domain.
- Admin demo: gateway numbers/enabled methods/shop save and drive the site's gateway page; submitted TrxIDs appear in Orders -> gateway payments and can be verified / rejected.
- A TrxID can be used once (trx_used), as in the real gw_submit_payment.
- Sheet: no method buttons / phone box; the gateway page chooses the method.

## Gateway always opens (demo + live)
- bKash / Nagad / Rocket are no longer greyed out in the purchase sheet; bKash is selected by default.
- Pay now always opens the embedded gateway page (#pay), for courses and for books.
- With no Supabase configured (SMC_CONFIG empty) the gateway page runs on a small built-in demo backend (only inside the iframe) so the full flow can be tested; with SMC_CONFIG set it uses the real step21 database.
- Fixed: book checkout in demo mode hid the TrxID box but never opened the gateway.

## Storefront "কোর্সটি কিনুন" now uses the in-app gateway flow (2026-11-10)
- Fix: on the public pages (home popular courses, সকল কোর্স grid, course detail sidebar + bottom CTA, and the sticky bottom bar) the "কোর্সটি কিনুন" button was a plain `<a target="_blank">` to the course's `buy_url` field, so buying a course left the site for an external page. All five buttons are now in-page buttons that open the SAME purchase sheet as the dashboard: login first if needed, then bKash / Nagad / Rocket (through the embedded `#pay` gateway page) or Card.
- Hardened: buying a course can never leave the site anymore. The old code kept the external `buy_url` as a `window.open` fallback if the purchase-sheet bridge was missing; that fallback is removed - without the bridge the button simply goes to the course detail page. The three built-in demo courses' placeholder links (`https://example.com/math-master`, `https://example.com/geometry-crash`, `https://example.com/hsc-higher-math-1`) are cleared to empty in both index.html and the admin demo data (the SQL demo seed never had them; `step17_remove_placeholder_data.sql` already cleans them out of a live database). No `example.com` course-buy link remains anywhere in the code.
- Tested: headless Chromium on the demo build - the courses grid shows the buy buttons as real buttons; clicking one goes to the login step (no external redirect), after login the purchase sheet reopens with the method row (bKash / Nagad / Rocket "শীঘ্রই আসছে" in demo, as designed - they go live once step21 has their numbers); the course detail page's `#buy` / `#buy2` / sticky bar all open the sheet, URL never leaves the site, no console errors. All script blocks still pass `node --check`.

## Payment gateway - #pay page (2026-11-10)
- New: the standalone gateway payment page (payments.html) is now embedded inside this single index.html as the `#pay` page - no extra file. The page is stored verbatim in the `gw-page-src` template and shown in a same-origin iframe, so its styles and scripts cannot touch the store. Only three lines of the copy were adapted: the Supabase URL + anon key now come from `window.SMC_CONFIG` (this site's project, where the new gateway database lives), and the link parameters (`?ref=&amount=&return_url=&shop=&lang=`) are passed in by the new `smc-gateway` controller because an embedded page has no query string.
- Opened from the payment buttons: in the course purchase sheet the bKash / Nagad / Rocket buttons are no longer "শীঘ্রই আসছে" when the gateway database has their number - the order is placed first (`create_course_order`), then the `#pay` page opens with the server-side amount, the customer pays there and submits the TrxID on the page. Card keeps the old manual flow. In the book checkout the bKash / Nagad / Rocket pay box now shows a "গেটওয়েতে পেমেন্ট করুন" button (order first, then the gateway page collects the TrxID); the old manual TrxID box stays as fallback when the gateway has no number or is down. Both flows return from the gateway to the store (`wm_status=submitted|cancel`) and finish with the waiting-for-verification view; the cart is cleared either way so no duplicate orders can be placed.
- URL `#pay` is a real route: opening it directly shows the gateway's demo payment (test mode) or the "not a valid link" card, reload on `#pay` restores the payment from sessionStorage, browser back / the floating ✕ closes it like a cancel.
- Footer: the "bKash, Nagad ও Rocket পেমেন্ট শীঘ্রই আসছে" strip switches to "পেমেন্ট এখন চালু" once the gateway is live.
- New: `sql/step21_payment_gateway.sql` (run after step2 and step14; safe to re-run): `gw_settings` (numbers, enabled methods, Binance rate, test mode, allowed origins - edited live from the admin "পেমেন্ট গেটওয়ে নম্বর" section), `gw_intents` (one row per payment link; the amount always comes from here, never from the URL), `gw_payments` (submitted TrxIDs, unique per transaction, `trx_used` / rate-limit / already-submitted protection), RPCs `gw_public_config`, `gw_create_intent`, `gw_get_intent`, `gw_submit_payment` (anon), `gw_admin_payments`, `gw_admin_set_payment` (admin), and `create_book_order` gains an optional `p_pending_payment` parameter so the order can exist before the TrxID is collected. Return URLs must be https and same-origin (or in the admin's allowed list).
- Tested: both HTML files' scripts pass `node --check`; the embedded page is byte-identical to the original payments.html except the three adapted lines (verified by diff); the gateway flows were reviewed against the step21 RPC contract. The SQL was reviewed but NOT run (no Postgres in this environment) and nothing was tested against a live Supabase project: run step21 once, set the numbers in the admin, and do one test payment.

## Audit fix 5, overview part (2026-11-10)
- #5 Admin overview (admin/index.html): on a live site the revenue chart and the "course enrollment status" cards are drawn from the server. The fixed demo curve and the "enrolled base number x price" revenue no longer show on a live site. Demo mode is unchanged.
 * Chart: course revenue = verified course payments (same rule as the revenue tile), book sales = confirmed / shipped / delivered book orders (plus any older paid book rows in `orders`), by order date in Bangladesh time. Tabs: 7 days (per day), 30 days (six 5-day buckets), 1 year (per month). Y axis scales from the real peak; a period with no sales says so instead of drawing a curve; on a phone the 12 month labels are thinned.
 * Enrollment cards: real enrollment rows per course, revenue = verified payments for that course, bar = share of the biggest course (the old fixed "/400" is gone). A course with no enrollments shows 0.
 * Loading / error (with retry and a hint to run step20) states instead of numbers. Refreshes when the orders poll sees a change and after a student's course access is edited or a student is deleted; a failed refresh keeps the numbers already shown.
- New: `sql/step20_admin_overview_stats.sql` (run after step7, step10, step14, step15; safe to re-run): `admin_overview_stats()`. Checks the caller's role (admin / editor / support), revoked from public/anon, granted to authenticated.
- Known: the revenue tile (step11) counts the `orders` table only, while the chart's book line also counts `book_orders`, so the tile and the chart total can differ by the book sales. COD book orders count as sales from "confirmed", before the cash is collected.
- Tested: admin in headless Chromium against a mock Supabase (29 checks: live chart and bars from server data, 7d / 30d / 1y tabs, empty data, failed first load + retry, loading state, refresh after an order change, lock and log in again, phone width, demo mode unchanged, no page errors). The SQL was reviewed but NOT run (no Postgres in the test environment) and nothing was tested against a live Supabase project: run step20 once in the SQL Editor and open the overview to confirm.

## Audit fix 5, students part (2026-11-10)
- #5 Admin students (admin/index.html): on a live site the student list is read from the server (profiles, enrolled courses, e-mail status, progress from lecture_progress) and nothing is kept in the browser. Demo students no longer show on a live site. Edit saves name, mobile, class, school, district and photo to `profiles` and course access to `enrollments` (tick a course = access now). Verify marks the e-mail confirmed on the server (one way: a verified student stays verified). Delete removes the account on the server after an explicit confirmation. Loading / error (with retry) / empty states.
- Live differences from demo, on purpose: no "new student" button (a login account can only be created by the student on the site), e-mail is read-only (it is the login), progress and streak are shown but not editable (they are calculated from the student's own activity), mobile must be 01XXXXXXXXX and unique.
- New: `sql/step19_admin_students.sql` (run after step7; safe to re-run): `admin_list_students`, `admin_verify_student`, `admin_delete_student`. All check the caller's role, are revoked from public/anon, and granted to authenticated. Delete is admin-only, cannot delete yourself or a non-student account.
- Known: removing a course from a student whose course came from a paid order does not change that order (it stays "success"). The list loads all students in one call, fine for a few thousand; add paging if it grows far beyond that.
- Tested: SQL on a scratch Postgres (full step1-step19 order, step19 twice, anon denied, student denied, support can list/verify but not delete, admin delete cascades, progress counts published lectures only); admin in headless Chromium against a mock Supabase (34 checks: live list, verify, edit, course add/remove, invalid and duplicate mobile, zero-row save reported as failure, delete with cancel, lock clears the list, error/retry/empty, demo mode unchanged). Not tested against a live Supabase project.

## Audit fixes 5 + validate_coupon (2026-11-10)
- #5 Admin coupons (admin/index.html): on a live site the coupon list is read from and written to the `coupons` table (create, on/off, delete). Demo coupons and invented usage numbers no longer show on a live site and nothing is kept in the browser. Form fields: type, amount, total limit (blank = unlimited), per student, minimum course price, expiry date. A used coupon cannot be deleted, only switched off. Loading / error (with retry) / empty states. Works before step18 is run (minimum-price field hidden). Demo mode unchanged.
- `validate_coupon` is signed-in only (PUBLIC/anon revoked, also in step7) and a user who submits 10 unknown codes in 10 minutes is blocked for the rest of the window. New: `sql/step18_coupons_admin.sql` (run after step7 and step12; safe to re-run): min_price column, sanity checks on new/edited coupons, coupon_attempts log, and the same anon revoke for start_exam, submit_exam, exam_ranking, my_exam_results and register_device (no page calls them).
- Tested: SQL on a scratch Postgres (full step1-step18 order, step18 twice, anon denied, order 2999 -> 2699, usage limit, guess limit, RLS, checks); admin in headless Chromium against a mock Supabase (23 checks). Not tested against a live Supabase project.

## Audit fixes 1, 3, 4 (2026-11-10)
- #1 `redeem_coupon` is internal only (revoked from public/anon/authenticated); only `create_course_order` calls it, and the usage limit is enforced inside the same UPDATE. New: `sql/step16_fix_redeem_coupon.sql` for databases that already ran step7.
- #3 Demo seed moved out of step2 into `sql/step2b_demo_seed.sql` (dev only). Even there: courses draft, books hidden, teachers/testimonials/marathons inactive, no example.com links, no invented enrolment/rating/review numbers, no placeholder phone. Demo seed adds the MATH10 coupon; the dashboard default no longer advertises it (step3). New: `sql/step17_remove_placeholder_data.sql` cleans a database that already has the old seed.
- #3 (site) chat answers no longer show `017XXXXXXXXX` / `{phone}`; the coupon input no longer hints MATH10; admin no longer shows demo phone/statistics as saved values on a live site.
- #4 The footer WhatsApp button has no built-in number. It shows only when `settings.contact.whatsapp` is a real number (01XXXXXXXXX is converted to 8801...). Admin settings now has a WhatsApp field.

## sites_v10 fix pass (2026-11-10) - admin/index.html only
- Student avatar: the upload box in the student editor was never wired up and the value was never saved. Now it uploads, saves `avatar`, and the photo shows in the student list.
- Teacher avatar: the photo was saved and shown on the student site but the admin teacher card only drew the initial letter. The card now shows the photo (falls back to the initial).
- Manual order: the "live site not connected" guard existed only on the card buttons. Quick-add and the search palette skipped it, opened the demo form and wrote an order that was dropped on save. The guard now sits inside openNewOrderModal(), and the Quick-add card is disabled on a live site.
- Theme: removed applyTheme(), the [data-stheme] click handler, body data-theme and site.theme defaults. No picker was rendered and no CSS used data-theme, so nothing could ever change. Course banner `theme` (colour) is a different field and is untouched.
- Login: removed the unreachable AUTH_URL fetch block. It stored a token that nothing ever verified, which looked like security but was not. Login is Supabase (SMCL) on a configured site, demo-only otherwise; the lock screen message now says so.

## smc-site v6 / package sites_v10 (2026-11-10)
Changed: smc-site_v5 -> smc-site (index.html only). admin/, sql/ and mcq-site_v5 are unchanged.

### Checkout
- Address is now Division -> District -> Upazila/Thana dropdowns (8 divisions, 64 districts, ~495 upazilas; Dhaka district also lists city thanas such as Dhanmondi, Mirpur, Uttara). Each dropdown unlocks after the previous one is chosen.
- One "Full address" box (house, road, area/union/ward, village) replaces the separate area and house/road fields.
- Landmark field with a "Recommended" tag.
- New optional fields: alternate mobile, email, address type (home/office).
- Estimated delivery time shown in the summary and on the success page. Edit `ETA` in the smc-checkout script to match your courier (default: Dhaka 1-2 working days, outside 3-5).
- Returning customers get their details pre-filled (saved in the browser after a successful order).
- Delivery charge rule unchanged (Dhaka district 60, others 120; the server still calculates it).
- No SQL change: the extra details are packed into the existing address and note columns of book_orders.
- Validation: division, district, upazila, full address (8+ chars) and an 01XXXXXXXXX mobile are required; email and alternate mobile are checked only if filled.

### Book detail page
- Sticky "Buy now" bar redesigned: slimmer bar, smaller flat button with an arrow, text centered. The old price is hidden when there is no discount.

## v24 (2026-11-10) - book checkout as its own page inside index.html + admin book orders (Step 15)
- index.html (student site): the book checkout popup is replaced by a full-screen checkout page at route #checkout (no new file). Opens from "Buy now" and from the cart; browser Back closes it; a reload on #checkout restores the books. Steps bar, editable items, contact, 64-district address (Dhaka 60 / outside 120), bKash / Nagad / Rocket (Send Money number with copy + TrxID + sender) or Cash on Delivery, order note, sticky total bar on mobile, success page with order number, and an order tracking view (order number + phone). Prices, stock and delivery charge are still decided by create_book_order on the server. All CSS is scoped to #ckp, so other pages are unaffected.
- NEW sql/step15_book_orders_admin.sql (run after step14 and step10): pay_verified, admin_note, timeline columns; admin_update_book_order (status, courier, tracking, note, payment check; stock is reduced on first confirm and returned on cancel); admin_delete_book_order; track_book_order now returns timeline dates.
- admin/index.html: NEW menu "বই অর্ডার": counters, status tabs, search, list, and a full detail window (customer, call / WhatsApp, address, books, totals, payment + TrxID check, courier + tracking, admin note, timeline, quick status buttons, packing-slip print, delete) plus CSV export. New orders appear within 5 s with a toast and a badge. Demo mode shows 3 sample orders.
- Checked in headless Chromium (demo mode): Buy now and cart paths, validation, order, success, Back, reload, tracking; admin list, detail, confirm. Not tested against a live Supabase project.

## v23 (2026-11-09) - student: real book orders, Bangladesh checkout (Step 14)
- NEW sql/step14_book_orders.sql (run once after step2 and step10): table book_orders (admin-only RLS), RPC create_book_order (guest checkout; price, stock and delivery charge computed on the server; max 5 pending per phone) and track_book_order (order id + phone).
- index.html: book checkout now has a 64-district list (Dhaka 60, outside 120), thana/upazila, order note, and bKash / Nagad / Rocket Send Money with TrxID + sender number. A method is enabled only when settings.payment has its number (pub.payment = {"bkash": "01...", "nagad": "01...", "rocket": "01..."}); otherwise it stays "coming soon". Live sites send the order to the server and show the order number; demo mode behaves as before.
- Not done yet: admin screen for book orders (status, courier, tracking), customer tracking page, stock decrement on approval. Orders can be read in Supabase table book_orders meanwhile. Not tested against a live Supabase project.

## v22 (2026-11-09) - student: contact, footer and About rows from settings (Step 12)
- NEW sql/step13_footer_defaults.sql (optional, run once; fills pub.contact.footerText / copyright only when missing).
- index.html (student site):
 * Removed from the page: the footer address / phone / e-mail, the footer blurb, the copyright line, the About page address / phone / e-mail rows and its Call / E-mail buttons, and the built-in phone in `SMC_PH` (now empty).
 * NEW renderContact(settings.contact), one renderer for everything above plus social, app-store and floating chat links. The live site calls it from get_public_site (cached copy first, then fresh); demo mode calls it with `SMC_DEMO_SITE.settings.contact` (same shape, copied from the step2 seed).
 * Each element starts hidden and appears only when its setting has a value: a missing phone / address / e-mail / footer text shows nothing (no placeholder, no old number). The About phone label shows the opening hours when `contact.hours` is set.
 * New optional keys in pub.contact: `footerText` (footer blurb) and `copyright` (footer last line).
 * With no phone set, the Call button and the chat fallback no longer try `tel:` or print an empty number; they say the support number is not added yet.
- Not changed: the dashboard help texts and the default chat answers still carry the `017XXXXXXXXX` / support e-mail placeholders. On the live site they were already replaced from settings.support / settings.contact (Step 3); only the demo shows the placeholder text. The "Ijaz" credit link in the copyright line is gone (plain text now); put the wording you want in the admin.
- No other hardcoded banner copy was found: the home hero comes from settings.home (v20) and dashboard banners from settings.dashboard + dashboard_banners (Step 3).
- Checked in headless Chromium: demo footer / About match the old text; a stubbed live site shows its own values in footer, About and the Call / E-mail links; a live site with no pub.contact hides every one of those elements; no page errors. Not tested against a live Supabase project.

## v21 (2026-11-09) - admin: site settings editor saves explicitly (Step 11)
- No SQL change (uses site_settings.updated_at from step1).
- admin/index.html:
 * Removed: the background (debounced) push of pub.home and pub.contact. The settings form no longer relies on a hidden sync after `saveDB()`.
 * NEW `async function saveSetting(name, value)`: upserts site_settings key `pub.<name>` with `updated_at`, through the admin session (REST, on_conflict=key). The Website Settings form calls `saveSetting('home', {...})` and `saveSetting('contact', {...})`; the dashboard / invoice / support editors use the same function.
 * The form merges its fields into the last saved copy, so keys that have no field here (CTA buttons, stat labels, WhatsApp, Telegram, opening hours, Instagram, TikTok, app links) are kept.
 * The "saved" toast appears only after both writes succeed; on an error (403 = no permission) a toast shows, the button comes back and the form keeps what was typed. E-mail is checked before saving.
 * NEW fields in the contact card: footer blurb and copyright line (saved as pub.contact.footerText / copyright, shown by the student footer in Step 12).
 * Delivery charges, Google client ID, ImgBB key and theme stay browser-side as before. Demo mode (SMC_CONFIG empty) makes no server call.
 * The content editors (About, why, steps, FAQ, testimonials, chat Q&A) still use the background push.
- Checked in headless Chromium with a stubbed server: two upserts with the merged values, no later background write to pub.home / pub.contact, 403 path re-enables the button, demo makes no server call. Not tested against a live Supabase project.

## v20 (2026-11-09) - student: homepage + course detail from get_public_site (Step 10)
- No SQL change (get_public_site and step2 seed already hold settings.home, home_faq, faq_general and courses).
- index.html (student site):
 * Removed from the page: hero title / eyebrow / sub / buttons / stats, the three hardcoded course cards, prices, "what is included", curriculum, FAQ, buy links, and the whole static course-detail page (the `<main id="top">` block is now an empty shell).
 * NEW renderHome(data.settings.home, data.courses): draws the hero and the popular-courses cards, and hands the same courses to the detail page. Course detail and cards are built from the same data.courses[i] by one mapper (mapCourse); a course the admin adds shows up on the home page, the course list, the detail page and search with no code change.
 * Loading: the hero stays empty (aria-busy) and the card area says "কোর্স লোড হচ্ছে…"; no old text or prices flash. A direct link to #course-<id> waits for the data and then opens the page.
 * Failure with no saved copy: "সাইটের তথ্য লোড করা যায়নি" with a retry button, and the course list says it could not load.
 * Search index no longer lists hardcoded courses/prices; courses and bundles come from data.courses.
 * Demo mode (SMC_CONFIG empty): the old built-in text now lives only in window.SMC_DEMO_SITE (same shape as the RPC, copied from step2 seed) and goes through the same renderHome. A configured site sets it to null. Demo home now shows all 3 courses (the old copy showed 2).
- Not changed: meta description / og tags (static for crawlers), the About page story text, the demo dashboard course catalog (CAT; on a real site it is already replaced from data.courses), the "why" / "steps" / teachers blocks.
- Checked in headless Chromium: demo mode matches the old page (hero, stats, FAQ, prices, includes); a stubbed live site shows its own hero, cards, prices, includes and FAQ on the home page, list, detail and search; slow-load and failed-load states; no page errors. Not tested against a live Supabase project.

## v19 (2026-11-09) - student: order pending screen (Step 8)
- NEW sql/step12_student_orders.sql (run once after step7 and step10, safe to re-run): create_course_order(p_course, p_method, p_phone, p_code) creates a pending order for the logged-in student and returns {ok, id, amount}.
 * amount is computed on the server (course price minus a valid coupon); a valid coupon is redeemed when the order is created
 * an already pending order for the same course is returned again (no duplicate); max 5 pending orders per student; already enrolled -> refused
- index.html (student site):
 * Removed: the instant "ভর্তি সম্পন্ন!" screen and the instant enrollment after paying.
 * NEW showPending(orderId, amount): real order ID, amount, status "অপেক্ষমাণ", heading "অ্যাডমিন অনুমোদনের অপেক্ষায়", button to Order History.
 * Real site: the course Buy button now opens the pay sheet (it used to open the external buy_url link). Pay calls create_course_order, then showPending with the server's order ID; the dashboard reloads so the order shows as pending in Order History. On an error the button comes back and a toast shows the message.
 * The course appears in "My courses" only after an admin approves the order (admin_approve_order, step10).
 * Demo mode: Pay shows the same pending screen with a local order ID and adds a pending row to Order History; the course is not unlocked, and a second order for the same course is blocked.
- Not tested against a live Supabase project (syntax-checked only).

## v18 (2026-11-09) - dashboard tiles read live numbers (Step 6)
- NEW sql/step11_dashboard_counts.sql (run once after step7, safe to re-run): admin_dashboard_counts() returns exact totals (students, orders, pending orders, paid revenue, enrollments).
- admin/index.html, overview tiles:
 * Removed the hardcoded +148500 added to revenue and the made-up "+18.4% this month" line.
 * Real site: students, orders, pending, revenue and enrollments come from the server (refreshed with the 5 s orders poll). Courses use COURSES (live) and show "published / total". A tile shows "—" until its data has loaded; if the step11 SQL is not run yet, orders still count from the loaded list and the others stay "—".
 * Revenue = verified (success / shipped) payments only. Enrollments tile = real enrollment rows, no longer the editable base number.
 * Demo mode: same tiles from the sample data (revenue now from sample paid orders).
- Not changed: the revenue chart, the Students page and the "course enrollment status" bars still use local/sample data.
- Checked with a stubbed server in demo, real-without-SQL and real-with-SQL. Not tested against a live Supabase project.

## v17 (2026-11-09) - orders from the server, 5 s polling, approve via RPC (Steps 4-5)
- NEW sql/step10_admin_orders.sql (run once after step7, safe to re-run): admin_approve_order(p_order) and admin_set_order_status(p_order, p_status), both return {ok, msg}.
 * paid course order -> enrollment is granted; no longer paid -> that payment enrollment is removed
 * book order paid / unpaid -> stock -1 / +1 (matched by title)
 * only admin / support roles; the audit log trigger on orders still records every change
- admin/index.html, real site only (demo keeps its sample orders and local behaviour):
 * orders are read from the orders table (never localStorage); loadOrders() runs on login and then every 5 s (paused while the tab is hidden; failures stay silent and retry). The page re-renders only when an order or status changed; a new order shows a toast.
 * Approve button, the status dropdown and the notification-panel approve / reject call the server. The local array change (order.status = 'success') is gone on a real site, and a success toast appears only after the server answered ok; errors show a toast and the list is re-drawn from the server.
 * Deleting a paid order first sets it to failed on the server (removes enrollment / restores stock), then deletes the row.
 * Local course enrolled counter (syncFulfil) is no longer touched on a real site: it would have been pushed as enrolled_offset.
 * Manual enrollment is switched off on a real site (it needs a student account); it still works in demo.
- Checked with a stubbed server: load, approve (RPC body {p_order}), toast after success, polling picks up a new order. Not tested against a live Supabase project.

## v16 (2026-11-09) - books, teachers, marathons, routine, site settings: server only on a real site (Step 10)
- admin/index.html (no SQL change):
 * On a configured site (SMC_CONFIG filled) books, teachers, marathons, routine, site settings, website content and chatbot Q&A are never read from or written to localStorage. They start empty and fill from the server; stale demo copies in the browser are ignored and removed.
 * An empty server table now stays empty. The old "upload the local/demo data on first login" behaviour is gone; rows are sent only when the admin adds or edits something.
 * Backup restore on a real site: only local data (orders, students...) is restored; courses, books, teachers, marathons and site texts stay as the server has them. Demo mode restores everything as before.
 * "Reset demo data" is disabled on a real site.
 * Logout clears these lists from memory.
 * Fix: dashboard no longer breaks when there is no routine yet (shows "no class").
- Notices (announcements) were already server-only since Step 6 (SMCC/SMCL); unchanged.
- Demo mode (empty SMC_CONFIG) behaves exactly as before.
- Decisions kept: course delete = draft; thumbnail saves; restore applies courses only in demo mode.
- Checked: every admin page renders in demo and real config without errors. Not tested against a live Supabase project.

## v15 (2026-11-09) - course lecture count + teacher text saved (Step 9)
- NEW sql/step9_course_extra_fields.sql (run once in the Supabase SQL Editor, safe to re-run): courses.lectures_count and courses.teacher_text.
- admin/index.html: the course lecture count and the teacher name text are now saved with the course and survive a reload.
 * Safe before the SQL is run: they are only sent once the server has the new columns, so course saving keeps working either way.
 * A teacher linked through course_teachers still wins over the text field.
- Decisions kept: delete button = move to draft; thumbnail saves; restore only applies courses in demo mode.
- Not changed yet: books, teachers, marathons, notices and settings still use localStorage + auto-push (next step).

## v14 (2026-11-09) - demo isolation + courses straight to Supabase (no localStorage)
- index.html + admin/index.html: new `IS_DEMO` flag (true when SMC_CONFIG url/anonKey is empty), set right under the SMC_CONFIG line.
 * Student site: demo login, demo account and demo dashboard data only exist when IS_DEMO. A configured site drops any stale demo session; logged-out visitors get the login sheet.
- admin/index.html:
 * `COURSES` replaces `DB.courses`. It is never read from or written to localStorage. Demo = in-memory seed (a reload resets it); real site = empty until the server answers, never demo data.
 * `loadCourses()` (called on admin login via SMCC.pull), `saveCourse(o)` (upsert, then reload) and `deleteCourse(id)`. The course editor and the curriculum editor save through saveCourse; the delete button uses deleteCourse.
 * `deleteCourse` unpublishes (status = draft) instead of deleting the row: deleting a course row cascades to enrollments, subjects, lectures, reviews and notices (step1 SQL). Swap the PATCH for DELETE in SMCC.deleteCourse if you really want that.
 * The Courses page shows "login required" / retry until the server data has loaded (real site only).
 * Course thumbnail is now saved and loaded with the course (the column already existed).
 * Courses are no longer part of the debounced auto-push; backup includes them, restore only applies them in demo mode.
- Not changed: books, teachers, marathons, notices, settings still use the old localStorage + auto-push path.

## v11 (2026-11-09) - admin: dead buttons + banner sizes
- Fix: the cross (X) and overlay-tap could not close a sheet after any edit, because window.confirm() is
 ignored in app/in-page previews. Replaced with an in-page confirm (smcConfirm) - also used for backup restore,
 demo reset and order-failed confirmations.
- Fix: every "সেভ করুন" button did nothing in sandboxed viewers (native form submit is blocked). Submit buttons
 and Enter now run the form handler directly; required-field errors show as a toast.
- Fix: localStorage/sessionStorage fall back to memory when the browser blocks them (page no longer stops half-way).
- Image link field: white field with link icon + labelled paste button (was a dark-theme grey box).
- Banners now keep their real 16:9 shape: uploader preview (whole image, shows pixel size + 16:9 hint), subject
 cards (were cropped to 16:5 on phones), class/chapter thumbnails and the context card.

# SMC site - Changelog

## v13.4 (2026-11-09) - Edit Section: plain back button, cleaner class rows
- admin/index.html, menu "এডিট সেকশন" (no SQL change):
 * Back is now just a plain "‹ পেছনে" at the top-left (no pill, no path steps, no extra box). The round back button inside the heading card and the path-step bar are removed. The parent names show as small grey text on the heading card instead.
 * Class rows: bigger video-style thumbnail with the order number and duration on it; live/draft switch, up, down, edit, delete grouped in one line (on phones the group sits under the title). The left arrow/grip box and the round number are gone.
 * Removed the dashed "add" tile at the bottom (the heading button does the same). On phones the heading button sits beside the title, not full width.
 * Subject and chapter cards: borderless icon buttons, shorter cover on phones.

## v13.3 (2026-11-09) - Edit Section: inside-the-course screens
- admin/index.html, menu "এডিট সেকশন" (no SQL change, same saving):
 * New "পেছনে" button at the very top of every screen inside a course (goes one level up), next to the path bar. The round back button in the heading card stays.
 * Subjects and chapters are now banner cards in a grid (cover image or icon, order number on the cover, name, count, previous / next, edit, delete) instead of plain rows. Drag and drop works on the cards.
 * Class rows: video-style thumbnail with the duration shown on it (the separate minutes chip is gone).
 * Phone: shorter cards, back button on its own line.

## v13.2 (2026-11-09) - Edit Section: extra details removed (same look)
- admin/index.html, menu "এডিট সেকশন": same v13 design (course banner cards, banner thumbnails, path bar, context card, live/draft switch). Only extra text was cut:
 * Page intro sentence and the course > subject > chapter > class chips
 * The three summary number cards (total / live / draft)
 * The grey note at the bottom of the course list
 * The "drag or use arrows" hint, the progress bar, the "on sale / draft" pill in the context card
 * The "not on website" chip on draft course cards, the PDF and notes chips on class rows
 * The helper sentence under the unlock time field
 * Preview note shortened to one line

## v13.1 (2026-11-09) - Edit Section visible in preview mode
- admin/index.html: menu "এডিট সেকশন" is now always shown. With SMC_CONFIG empty it runs on built-in sample data (3 courses, subjects, chapters, classes) so the page can be previewed and clicked through. Nothing is saved; a reload resets it.
- With SMC_CONFIG filled in, behaviour is unchanged (real Supabase data).
- Publish, Website content and Student dashboard menus are still hidden until SMC_CONFIG is set.

## v13 (2026-11-09) - Edit Section redesign (admin only)
- admin/index.html, menu "এডিট সেকশন": new look, same data and same Supabase calls (no SQL change, student site unchanged).
 * Courses: card grid with cover image, চালু / ড্রাফট badge, subject count, and summary numbers (total / live / draft).
 * Inside a course: clickable path (সব কোর্স > কোর্স > বিষয় > অধ্যায়), a context card with a back button, and a list header with a "new" button.
 * Rows: number badge, banner thumbnail, chips (video type, PDF, notes, minutes, unlock time), a real live / draft switch, icon-only edit and delete.
 A live class with no video link is highlighted in red. Chapter level shows a live/draft progress bar and a warning count.
 * Reordering: arrow buttons (bigger on phones) or drag on desktop. Saving is unchanged (only changed rows are saved).
 * Forms: grouped sections (basics, video and resources, schedule, banner, status). The video link box tells you at once if the link is YouTube / Vimeo / Drive / mp4
 or will only show an "open video" button. Banner is collapsed on the class form. Status is two big choices instead of a drop-down.
 * Loading skeletons, empty states with an add button, retry on error.
- Fix: opening a course / subject / chapter briefly showed the previous level's rows under the new level while loading. The list is now cleared first.
- Fix: the page scrolls to the top when you go one level deeper or back.

## v12 (2026-11-09) - Course builder + video player (Step 8)
- sql/step8_course_builder.sql (run after step3b): banner_url on subjects, chapters, lectures; https-only link checks;
 get_my_curriculum() now also returns the class video link, notes and banners. Only an enrolled student of a
 published course gets them, and only for live, already-unlocked lectures.
- admin: new menu "এডিট সেকশন" (pencil, shown when SMC_CONFIG is set). Courses (banner + name) > subjects > chapters > classes.
 Each level: add, edit name / banner / order, delete, move with up-down buttons or drag. Class form: video link, PDF link,
 notes, minutes, unlock time, live / draft. Banners use the existing ImgBB uploader (set the ImgBB key once).
- student site: enrolled course now plays the class video inside the page (YouTube / Vimeo / Google Drive / direct mp4),
 shows class notes, and uses banners on subject, chapter and class cards. "Mark complete" no longer restarts the video.
 A link that cannot be embedded shows an "open video" button. Demo mode is unchanged.
- Not changed: mcq-site, other SQL steps.
- Setup: run step8 in Supabase SQL Editor, then upload the new admin/index.html and index.html. A course must be
 "published" and a class "live" (লাইভ) before students see it.

# Shafik Math Care - Changelog

**Package version: v4** (folder smc-site_v4). Versioning restarted at v4 for the two-site package.
Entries below numbered v9 to v15 use the old numbering; the newest entry (v15) is what v4 contains.

## v15 (2026-11-09) - bKash, Nagad, Rocket marked "coming soon"
- index.html (student site):
 * Course checkout: bKash, Nagad and Rocket buttons are greyed out and cannot be selected (label: "শীঘ্রই আসছে"). Card is now the default.
 * Book checkout (both places): bKash and Nagad are greyed out. Cash on delivery stays the default.
 * Footer payment logos: the three are dimmed, with a small "coming soon" line under the strip.
 * "How it works" step and book delivery texts no longer promise these methods.
 * Enrollment fallback payment label changed from "bKash" to "Card".
- Not changed: Card and Upay/DBBL/City logos, demo order history rows, and the admin panel (its gateway list is only a default value; there is no admin switch for it yet).
- If "enrollment steps" are edited in the admin (site content), that saved text replaces the built-in step text.

## v14 (2026-11-09) - Scheduled notices
- NEW sql/step6_scheduled_notices.sql (run once in the Supabase SQL Editor, safe to re-run):
 * adds announcements.publish_at; old notices keep their original date
 * students only see a notice once publish_at has passed (policy ann_read and get_my_dashboard())
- admin/index.html, only when SMC_CONFIG is set:
 * New and Edit notice forms: "publish later" option with a date and time (must be in the future)
 * Scheduled notices show "নির্ধারিত: <time>" in the admin list; unticking the option on a scheduled notice publishes it now
 * If the SQL has not been run yet, the notice page still works as before and the form shows a hint to run it
- main-site: no change. A scheduled notice reaches a student the next time the dashboard loads or refreshes (no live push).
- Not in this step: notice expiry (auto-hide after a date).

## v13 (2026-11-09) - Step 6 completed: notices and publish
Notices (post / delete) and publish-draft toggles for courses, chapters, lectures and exams were already live from v9. This step fills the gaps:
- admin/index.html (was smc_admin_v12.html), only when SMC_CONFIG is set:
 * Notices: new Edit button (text, audience, pin) and a Pin / Unpin button on each notice
 * Publish page: per-lecture "unlock time" (date and time before which students cannot see a published lecture; can be cleared)
 * Publish page: per-course "publish all draft lectures" button (with confirmation)
- No SQL change. Uses the existing admin policies on announcements and lectures.
- Folder layout: the site now lives as index.html (student site) and admin/index.html.
- Not in this step: scheduled notices (send at a set time) and notice expiry need new columns and are not built.

## v12 (2026-11-08) - Step 3 completed: student dashboard
- admin/smc_admin_v12.html (was v11): new menu "স্টুডেন্ট ড্যাশবোর্ড" (visible when SMC_CONFIG is set). Saves straight to Supabase:
 * Texts: welcome message, coupon line (or hide it), sidebar menu names (pub.dashboard)
 * Invoice details: name, address, logo (pub.invoice)
 * Support: phone, payment-help phone, email, hours (pub.support)
 * Banners per batch (dashboard_banners): add / edit / delete, on-off, order
 * Exams (exams table): add / edit / delete, public or per course, link, questions, minutes, marks, live/draft
 * Review moderation: approve / hide / delete; the course average rating is recalculated by the server
- main-site/SMC_step3.html: enrolled-course page (when connected)
 * mentors come from the course's teachers (no more fake "3 mentors")
 * rating and review count come from approved reviews (no more fake 4.9 / 120)
 * students can write a review (1-5 stars + text) or edit it; it goes to "pending" until approved
 * Announcements tab: only this course + everyone/batch notices; Routine tab: only this course + general,
 with a Join button for https links; Exams tab: this course's exams with link + the student's results
 * the "demo mode" note, demo login box and demo buttons are switched off on a connected site
- sql/ unchanged (v11 SQL already had the tables and policies these need).
- Not in this step: video player and lecture editor (Step 5), results come from your exam system,
 orders come from your payment system (the dashboard only shows them).

## v11 (2026-11-08) - Website content editors
- admin/smc_admin_v11.html (was v10): new menu "ওয়েবসাইট কনটেন্ট" (visible when SMC_CONFIG is set).
 Edits and syncs to Supabase: About page (hero, story, quote, mission, vision, offers, how-it-works),
 "Why us" cards, enrollment steps, home FAQ, general FAQ, testimonials, batch list.
 Lists support add / remove / reorder.
- Chatbot Q&A (Coupons & Notices page) now also saves to pub.chat_qa.
- Fix: teacher profile photo was not saved to the server (avatar_url).
- Failed first load now shows a retry button.
- sql/ and main-site/ unchanged.
- Still open: subject/chapter editing (Step 5), course "enrolled" is the base number,
 routine uses delete-and-reinsert on save.

## v10 (2026-11-08) - Steps 1-2 completed: admin <-> Supabase content sync
- admin/smc_admin_v10.html (was v9): new SMCC module. After admin login it loads
 settings, courses, books, teachers, marathons and weekly routine from Supabase and
 saves every later edit back (debounced, 900 ms).
- Safety: no push before first successful load; empty server table => local data
 uploaded as first-run seed; deleting a course only sets it to draft.
- Not yet covered: About / Why / Steps / FAQ / testimonials / batches editors,
 subject & chapter editing (Step 5), course enrolled = base number only.
- sql/ and main-site/ unchanged from v9 package.

## v9 and earlier
- SQL steps 1, 2, 3, 3b; main site SMC_step3.html; admin v9 with live notices + publish.

## Setup
1. Run sql/step1 -> step2 -> step3 -> step3b in Supabase SQL Editor.
2. Fill SMC_CONFIG (url, anonKey) in admin and main-site files.
3. Set your admin user's profiles.role = 'admin'.

## v4.1
- Demo login (demo123) and its on-page hint work only when SMC_CONFIG is empty; hidden/disabled once Supabase is configured.
- Checkout coupons are validated by `validate_coupon` / `redeem_coupon` on the server (expiry, usage limits, per-user limit). Built-in MATH10 remains only in demo mode.
- New `sql/step7_exams_coupons_security.sql` (top-level sql folder): roles (admin/editor/support), student block + device limit, coupons, server-graded MCQ exams (answers unreadable by students, server timing, attempt limit), rankings.

## v5.x - Step 13: real save/approve toasts
- New `errMsg(e)`: every save/approve/delete failure toast now shows the real server/network message (was a generic "আবার চেষ্টা করুন").
- New `savedToast()` + `SMCC.flush()`: content/batches/teachers/books/marathons/testimonials/routine/settings saves used to toast "সেভ হয়েছে" before the debounced server write. They now push immediately and toast only after the server answered (or show the real error).
- `SMCC.push` is serialised and resolves only after the write finishes (no more silent "busy" skip).
- Orders (approve / status / delete), notices, lectures, banners, exams, reviews, course save already toasted after the await; only their error text changed.
- Demo mode (local only) still toasts immediately, since nothing is sent to a server.
