# v25 - MCQ Phase 1: database layer (`sql/step38_mcq_v2.sql`)

Run once in the Supabase SQL editor after step37. Idempotent (re-run safe). **No front-end change needed to run it** -
`start_exam`, `submit_exam`, `exam_ranking`, `my_exam_results` keep their signatures and old response keys, so the
current main-site runner keeps working.

## What it adds
- Columns: exam subject/topic, `exam_type` (scheduled|live), shuffle_q/shuffle_opts, floor_zero, pre_minutes,
  review_mode (never|after_submit|after_end), live_state/live_started_at; question explanation/topic;
  attempt warns/flagged/draft/skipped/total/auto_closed. Tables `mcq_classes`, `mcq_subjects` (RLS: read = signed-in, write = admin/editor).
- Guards: option count 2-6, answer key must be a real option, cannot publish an exam with no questions / missing keys.
- Student RPCs: `start_exam` (v2: race-safe lock, resume running attempt, live/scheduled/window codes), `save_exam_progress`,
  `submit_exam` (v2: floor-zero, skipped/total, malformed answers ignored, late -> draft only), `log_exam_warning`,
  `exam_review` (answers/explanations released only when no retry is possible), `live_exam_status`, `get_mcq_catalog`.
- Admin RPCs (role checked inside): `admin_save_question`, `admin_import_questions` (all-or-nothing, max 1000),
  `admin_exam_results`, `admin_exam_question_stats`, `admin_regrade_exam`, `admin_live_start/end/reset`.
- Stale attempts (never submitted, past deadline + 30 s) are auto-closed and graded from the last autosave.

## Security unchanged
Students still cannot read `mcq_questions` / `mcq_answer_keys`; `start_exam` never returns keys; anon has no EXECUTE on any new function.

## Tested
`archive/mcq-legacy/retired-tests/_tests_step38/` (retired; superseded by `sql/_tests_step47/`–`_tests_step54/`) replayed a stub schema + step7 on PostgreSQL 16 and checks 25 cases (guards, rollback, RLS, role checks,
limits, floor-zero, review gating, live clock, stale close, stats, regrade, anon denial). Test-only; do not run on production.

## Deliberately not changed
`get_public_site()` (latest definition is in step35) is untouched; the dashboard should call `get_mcq_catalog()` in Phase 2.
Remaining: Phase 2 student runner, Phase 3 admin Exam Portal, Phase 4 cutover.
