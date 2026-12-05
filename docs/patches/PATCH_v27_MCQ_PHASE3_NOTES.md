# v27 - MCQ Phase 3: admin Exam Portal
Only `smc-site/admin/index.html` changed (plus tests and notes). Run `sql/step38_mcq_v2.sql` first. See the v27 entry in `smc-site/CHANGELOG.md`.

## Not done here (on purpose)
* **Phase 4 cutover**: `smc-site/admin/mcq/` and `smc-site/mcq/` (the standalone prototype with a localStorage password gate) are still in the deploy folder. Delete them at cutover; `/admin/mcq/` is currently reachable behind the same headers.
* **Roster UI** (roll/section list): the results sheet already shows class/roll from `student_flags` if present, but there is no screen to import a roster. Waiting on your decision from the plan.
* Class/subject lists are suggestions; exams store class/subject as text, as before.

## Known gap carried from Phase 2 (step38, not changed)
`start_exam` returns questions in `pos` order when a student RESUMES but randomised on a fresh start when shuffle_q is on. Fix in SQL: store the order on `mcq_attempts` at start.

## What the tests prove, and don't
They prove the admin page's behaviour and the exact payloads it sends. They do NOT prove the real database or RLS (use `sql/_tests_step47`–`sql/_tests_step54` and staging; `_tests_step38` is archived), real phones, or the visual look of the new sheets on small screens.
