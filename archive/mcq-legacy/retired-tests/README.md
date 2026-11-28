# retired-tests (v31)

These tests exercised code that was removed in v30/v31, so they cannot pass any more. They are kept for reference only.

| File | Tested | Removed in |
|---|---|---|
| `phase2/test.js` | the student MCQ runner inside `smc-site/index.html` (Dashboard > Public Exams) | v30 |
| `phase3/test_pure.js`, `phase3/make_fixtures.py`, `phase3/fixtures/` | the Excel/CSV question-import parser inside the in-panel Exam Portal of `smc-site/admin/index.html` (`MQ-PURE` block) | v30 |

The database side (`sql/step38_mcq_v2.sql` and `sql/_tests_step38/`) is untouched.
