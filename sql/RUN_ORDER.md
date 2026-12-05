# SQL run order

Run these in the Supabase SQL editor, in this order. Every step is idempotent (safe to re-run).
`./sql/build_all.sh` joins them into one file (`deploy/ALL_STEPS.sql`) so you do not have to do it by hand.

**Fresh database:** `step1` → `step54`, numeric order (`step3` then `step3b`), **skipping** `step17` and `step49`.
After `step32`, run `step13_footer_defaults.sql` again (it sets the footer text and copyright). The script does this for you.

**A database that already loaded the old demo seed:** run the same list **and** `step17_remove_placeholder_data.sql` and
`step49_remove_demo_data.sql`  (`./sql/build_all.sh --with-cleanup`).

| Step | What it is |
|---|---|
| `step1` – `step16` | Schema, public site, student dashboard, course builder, orders, coupons, book orders |
| `step17` | Clean-up of placeholder data — **only** if the old seed was loaded |
| `step18` – `step31` | Coupons admin, payment gateway, race-condition fixes, content protection, Google-only sign-in, API grants |
| `step32` | **Public content defaults.** Without it (or content you add in the admin) the homepage has headings only. Re-run `step13` after it |
| `step33` – `step37` | Hardening, admin e-mail login, teacher avatars, gateway fixes |
| `step38` | MCQ v2 — must come **before** step39–44 |
| `step39` – `step44` | Payment/order split, MCQ class sync, flow fixes, book gallery, payment number |
| `step45` – `step47` | Security hardening, exam integrity, scheduled exams — run `step47` **before** uploading the admin page |
| `step48` | Drops dead RPCs |
| `step49` | Removes old demo rows — **only** if the old seed was loaded |
| `step50` | **Payment hardening**: coupon released only on cancel, no TrxID on a cancelled order, no verify after the amount changed, secret-grade references, audit log (`gw_payment_audit`). Safe to run on a live site |
| `step51` | **Exam-engine hardening**: no answer key while the window is open (new exams), junk answers cleaned, expired attempts settled for the student, repeat-safe submit, ranking only for finished students. Safe to run on a live site |
| `step52` | **Order abuse guards**: `create_book_order` is wrapped with per-IP / per-phone / global limits that answer a normal message (the original moves to `_create_book_order_core`, closed to API roles); `track_book_order` throttles failed look-ups. New table `abuse_log` (no API access). Safe to run on a live site |
| `step53` | **Audit & integrity hardening**: closes `log_exam_warning()` deadline bypass (+3s grace, settles from draft), enforces `student_flags.blocked` across curriculum/dashboard/orders/exams, blocks verifying payments on cancelled orders (`order_closed`), fixes multi-use coupon `limit 1` refund + superseded intent cancel, validates book-order payloads before burning phone/global quota, adds `abuse_log` cleanup to `track_book_order`, restores `complete_onboarding()` `smc.onb` reset, and adds missing performance indexes. Safe to run on a live site |
| `step54` | **Supabase Advisor security & performance cleanup**: locks mutable `search_path` on remaining 8 helper functions, revokes API `EXECUTE` on internal `gw_origin_allowed`, adds `audit_log_archive` primary key, adds 14 covering foreign-key indexes, wraps `auth.uid()` as `(select auth.uid())` across 14 RLS policies, and splits overlapping `FOR ALL` admin policies to clear all 103 duplicate permissive policy warnings. Safe to run on a live site |
| `step55` | **Public book stock & gateway defaults**: exposes live available `stock` (deducting pending book orders) inside `get_public_site()`. Safe to run on a live site |
| `step56` | **ExamPulse MCQ upgrade**: adds Bangladesh Board 3-pattern support (`qtype`, `stem`, `stmts`), per-question `marks` & optional `neg_mark` override, `qtype_mode`, weighted grading (`mcq_grade_full`), dynamic `pub.mcq_portal` settings (`tab_limit`, `notice`, `instant_result`, `require_roll`), `admin_duplicate_exam`, `admin_bulk_copy_questions`, `admin_bulk_delete_questions`, `admin_preview_exam`, and updated student/review RPCs. Safe to run on a live site |

`sql/_tests_*` folders are test scaffolding. Never run them on production.
