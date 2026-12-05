# retired-tests (v31)

These tests exercised code that was removed in v30/v31, so they cannot pass any more. They are kept for reference only.

| File | Tested | Removed in |
|---|---|---|
| `phase2/test.js` | the student MCQ runner inside `smc-site/index.html` (Dashboard > Public Exams) | v30 |
| `phase3/test_pure.js`, `phase3/make_fixtures.py`, `phase3/fixtures/` | the Excel/CSV question-import parser inside the in-panel Exam Portal of `smc-site/admin/index.html` (`MQ-PURE` block) | v30 |

| `_tests_step38/` | early MCQ v2 SQL tests on a pre-step47 `profiles` stub (superseded by `sql/_tests_step47`–`_tests_step54`) | v38 |

The database migration `sql/step38_mcq_v2.sql` itself remains part of the migration chain; only its stale test stub `_tests_step38/` is archived here.
