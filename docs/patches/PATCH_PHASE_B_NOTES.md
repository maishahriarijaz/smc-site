# Phase B — daily-work speed-ups (admin/index.html only, UI only, no SQL)

Deploy: replace `smc-site/admin/index.html`. No DB change. Build tag left at `sites_v29-flow-fixes`
(run_tests.sh requires admin and public pages to carry the same tag).

| Part | What changed |
|---|---|
| 6 | Dashboard "আজকের কাজ" card: pending payments, orders, book orders, low stock, draft courses. One tap goes to the page. |
| 7 | Global search now also finds TrxID (payments), book orders (id/name/phone/trx), teachers, coupons. |
| 8 | Quick-add: +4 cards (coupon, teacher, routine, payment verify) → 12 total. Also in search "কাজ". |
| 9 | Every `.adm-tbl` (desktop): tap header to sort (Bangla digits/commas aware), row count under table. |
| 10 | Orders: checkboxes on paid+pending orders, select-all, bulk confirm (in-page confirm, server RPC per order), selected CSV. Students: CSV export. |

Not done: bulk publish/unpublish of courses (touches the step28 publish-lockdown rules — needs a DB-side check first),
sort on phones (table headers are hidden there; rows are cards).

Tests: e2e_admin.py 67/67, run_tests.sh 26/26, plus a new browser smoke test (12/12).

## Raw images (no overlay) — UI only, no SQL
Uploaded course banners / thumbnails / book covers now show the raw image: no dark gradient wash, no glow,
and no title/badge/play-pill drawn on top. Public: `smc-site/index.html` (JS: `ban()`, profile course thumb;
CSS: `<style id="raw-images">` in `<head>`). Admin: course-card preview + book cover (`admin/index.html`).
Admin status pills (চালু/ড্রাফট) are kept. To restore any overlay, delete its line in the `raw-images` block.

### Raw images, part 2 — banner fields removed, no demo info
Admin course form: removed the banner title (h1), highlight (h2), theme colour and chips boxes. New courses start with
empty banner text; saving a course clears h1/h2 and keeps only the class/batch chip. Course card previews (admin + public)
show the uploaded picture or stay empty (no demo title, "SHAFIK MATH CARE", chips, % OFF or colour).
No SQL change (columns stay, just unused). Books and other defaults (duration "৩ মাস", teacher "Shafik Sir") untouched.

### Raw images, part 3 — demo seed
`sql/step2b_demo_seed.sql` (dev only, courses stay draft) no longer inserts demo banner text, chips or theme for the
3 sample courses (banner_h1/h2/theme = null, chips = empty). Only matters if the seed is run again; no migration needed.

### Books: multiple pictures (needs SQL — apply step43 FIRST)
- `sql/step43_book_gallery.sql`: `books.gallery text[]` (extra pictures) + `get_public_site()` (step40's version, only change: books return `gallery`). Idempotent.
- Admin → book form: front cover + 4 more upload slots (back cover, extra pictures). Empty slot = not shown.
- Public book page: thumbnails under the main picture appear when there is more than one picture; tapping switches the main picture.
  The old generated "back cover" (features / author / price on a gradient) is no longer shown.
- Deploy order: step43 SQL → admin/index.html + index.html. (Admin saving a book before step43 is applied fails: unknown column.)

### Simpler admin (UI only — no SQL)
- **Today first:** the dashboard now opens with "আজকের কাজ" (big tap buttons), then 4 quick-add buttons, then the class strip;
  numbers and charts sit below under "সংখ্যা ও হিসাব".
- **Short menu:** 8 items (আজকের কাজ · পেমেন্ট যাচাই · কোর্স অর্ডার · বই অর্ডার · কোর্স · ক্লাস ও ভিডিও · বই · এক্সাম) plus
  "আরও দেখুন" (students, teachers, routine, publish, coupons, site text, student dashboard, settings). The page you are on stays open.
- **Plain words:** menu names, Today tasks, dashboard headings and image-upload messages (no "ImgBB / API Key / cloud").
- **Short course form:** name, class, prices, buy link, picture on one screen; teacher, lectures, duration, enrolled count and the
  two lists are under "আরও অপশন". A new course no longer starts with pre-written "what is included / who is it for" text.
- Test: `python3 tests/phase3/ui_simple.py` (needs playwright; 18 checks).

### Fewer mistakes + phone first (UI only — no SQL)
- **Live preview:** course and book forms show a small "ছাত্ররা এভাবে দেখবে" card at the top (picture, name, price, old price struck through) that updates as you type. Unsafe picture links (e.g. `javascript:`) are ignored.
- **Save bar always visible:** the Save/Cancel row on the course and book forms sticks to the bottom of the screen on phones.
- **Place is kept:** saving, filtering or any re-render of the SAME page keeps your scroll position (moving to another page still starts at the top).
- **Saved message:** "✓ “<name>” সেভ হয়েছে".
- **Sort on phones:** table headers are hidden on phones, so each sortable table gets a "সাজান…" picker above it.
- **Confirmations unchanged on purpose:** still asked for deleting, cancelling/failing an order, payment verify/reject (ADM-01), bulk order confirm, overwrite conflicts and closing a form with unsaved changes.
- Already in place (not re-done): big tap targets, 16px inputs (no iOS zoom), one-column forms, tables turning into cards.
- Test: `python3 tests/phase3/ui_phone.py` (10 checks).

### Payments & Orders redesign (needs SQL — apply step44 FIRST)
- `sql/step44_payment_number.sql`: `gw_payments.pay_no` (permanent running number, oldest = 1, never reused) + `gw_admin_payments()`
  (step41's version, only change: rows also return `pay_no`). Idempotent. Without it the panel numbers the loaded payments itself.
- **পেমেন্ট যাচাই:** one card per payment — #number, status, time (+ "x ঘণ্টা আগে" while waiting), name, tap-to-call phone, Transaction ID
  (large, with কপি), method + amount, WHY (কোর্স / বই + item name), order link, big যাচাই / বাতিল buttons.
  Search by name, phone, TrxID, item, order id or `#07`. Waiting payments are highlighted.
- **কোর্স অর্ডার:** card = order id + date + type, item, name + phone, amount + method, the linked payment (#number + TrxID),
  payment chip + order chip, confirm button (with a hint when the payment is not verified yet).
- **বই অর্ডার:** the table became the same card style (books, amount, method, TrxID, courier, বিস্তারিত).
- Tests: `python3 tests/phase3/ui_pay.py` (46 checks, both with and without step44).

### Top bar: scroll effect removed (UI only)
Removed the red line along the bottom of the top bar (`.adm-top::before`) and the red scroll-progress line that grew as you scrolled
(`.adm-top::after` + the `onScroll` listener that set `--pn`). The bar itself (blur, shadow) is unchanged.
