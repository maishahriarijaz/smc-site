Scratch-database tests for step42 (never run on production). Each file runs in a transaction and ends with ROLLBACK.
Run after step1..step42 on a throwaway Postgres/Supabase branch:
  psql "$SCRATCH_DB_URL" -f 01_payment_book_class_flows.sql
  psql "$SCRATCH_DB_URL" -f 02_coupon_guard.sql
  psql "$SCRATCH_DB_URL" -f 03_book_order_owner.sql
  psql "$SCRATCH_DB_URL" -f 04_mcq_student_flow.sql
Expected: student submit_ok=true; direct student write blocked; confirm before verify = payment_not_completed;
verify then confirm = ok + 1 enrolment; manual-TrxID book order starts 'submitted', confirm_unpaid = payment_not_completed,
pay_and_confirm = true; adding an MCQ class works; free coupon keeps the paid pending order (same_order = t).
03: owner sees own book order; a student who takes the old phone sees 0; guest (no owner) order still phone-matched.
04: class-filtered catalog (messy spacing/case ok), start/autosave/3 warnings then submit scores real answers (1.75), 2nd attempt refused, future exam blocked.
Note: these assume a Supabase-like auth stub (auth.uid() reads request.jwt.claim.sub); users need raw_app_meta_data provider=google.
