# Phase 4 - MCQ cutover runbook (v28)

> **Superseded in part (v30/v31).** The *file layout* described below (MCQ inside the main site and the Exam Portal inside the panel, `/mcq` redirect rules) was replaced: the MCQ admin is now the archived page `smc-site/admin/mcq/` reached by a sidebar link, and the client site has only the `mcq/index.html` redirect. The database, rollback and security parts of this runbook still apply. Its smoke tests 11 and 12 are replaced as described in `DEPLOYMENT_CONFIG.md` §3.5.

Assumes Cloudflare Pages (the `_redirects`, `_headers`, `.assetsignore` files point to it) and a Supabase project. Do **staging first, then production**.

## What changed in the files (v28)
* Deleted from the deploy: `smc-site/mcq/` and `smc-site/admin/mcq/` (the localStorage prototype). The repo-root `mcq/` stays as reference only (see `mcq/RETIRED.md`).
* Public header "MCQ পরীক্ষা" now opens `#exams` (guests get the Google sign-in first, then the exams page). The extra "MCQ" link in the student dashboard menu and in the admin sidebar is gone - Public Exams / Exam Portal already exist there.
* `_redirects` (site) and new `admin/_redirects`: `/mcq` and `/mcq/*` go to the site / panel root. Old bookmarks do not 404.
* README updated; build tag is `sites_v28-mcq-cutover` on both pages.

## Order (important)
1. **Database first.** `step38` is additive and backward compatible, so the OLD front end keeps working on the NEW database. The reverse is not true: the new front end needs step38.
2. Front end second (site, then admin). Never upload the new pages before step38 is run.

## A. Staging
1. Supabase staging project: SQL editor -> run `sql/step38_mcq_v2.sql` (needs step37 already applied). Re-running is safe.
2. Verify (read-only; expected values in the comments):
```sql
select count(*) from public.mcq_exams e where e.published and not exists (select 1 from public.mcq_questions q where q.exam_id = e.id); -- 0
select count(*) from public.mcq_questions q left join public.mcq_answer_keys k on k.question_id = q.id where k.question_id is null; -- 0
select has_function_privilege('anon','public.start_exam(uuid)','execute'); -- false
select has_function_privilege('anon','public.get_mcq_catalog()','execute'); -- false
select has_function_privilege('authenticated','public.mcq_grade(uuid,jsonb)','execute'); -- false (internal)
select has_function_privilege('authenticated','public.admin_save_question(uuid,uuid,text,jsonb,int,text,text,int)','execute'); -- true (role is checked inside)
select count(*) from pg_policies where tablename in ('mcq_questions','mcq_answer_keys') and qual not ilike '%has_role%'; -- 0
```
 If the first two return rows, fix those exams/questions before publishing anything (the publish guard only protects new publishes).
3. Deploy the v28 site and admin to a staging Pages project (point `window.SMC_CONFIG` at the staging Supabase). Console: `SMC_BUILD` must print `sites_v28-mcq-cutover` on both.
4. Run the smoke tests below with **three accounts**: an admin, student A, student B (plus one blocked student).

### Smoke tests (from the plan's "test before launch")
| # | Do this | Expected |
|---|---|---|
| 1 | As student A, REST `GET /rest/v1/mcq_answer_keys?select=*` and `/mcq_questions?select=*` with A's token | `[]` both |
| 2 | As A, `GET /rest/v1/mcq_attempts?select=*` after B has submitted | only A's rows |
| 3 | Start an exam, wait past duration + 30 s, then submit | late answers ignored (graded from the last autosave) |
| 4 | Exam with `max_attempts = 1`: finish, start again | "চেষ্টার লিমিট শেষ" |
| 5 | Block student B (admin Students), B taps start | "অ্যাকাউন্ট ব্লক করা আছে" |
| 6 | Live exam: wait in the lobby on a phone, then change the phone clock +1 h, admin presses Start | exam starts at the admin's Start; countdown follows the server, not the phone |
| 7 | A switches tab 3 times | auto-submit; admin results show the warnings |
| 8 | As a student token call `rpc/admin_exam_results` and `rpc/admin_save_question` | error 42501 "not allowed" |
| 9 | Admin: publish an exam with no questions | blocked with the Bengali message |
| 10 | Admin: import `tests_mcq_phase3/fixtures/good.xlsx` | 3 valid, 2 skipped rows listed; import adds 3 |
| 11 | Open `/mcq` and `/admin/mcq/` | land on the site / the panel, not a 404 or the old app |
| 12 | Logged-out visitor clicks "MCQ পরীক্ষা" | Google sign-in, then Public Exams |

## B. Production (only after staging is clean)
1. Take a Supabase backup/point-in-time marker.
2. Run `sql/step38_mcq_v2.sql`; run the verification queries above.
3. Upload `smc-site/` (site) and `smc-site/admin/` (admin project) from this package. Because the old `mcq/` folders are no longer in the package, **also delete `mcq/` and `admin/mcq/` from the live projects** if your deploy method only adds files (Pages "direct upload" replaces the whole bundle; a git deploy follows the repo).
4. Hard-refresh; check `SMC_BUILD`, then smoke tests 1, 8, 11, 12 on production with a real admin and a real student.
5. Watch for 24 h: attempts being created and submitted, no spike of `start_exam` errors.

## Rollback
* Front end: redeploy the previous bundle (v26/v27). It runs on the step38 database, so no database rollback is needed.
* Database: **do not drop** step38 columns/tables once students have attempts. If a function misbehaves, fix it with a new SQL file.

## Security checklist - status
| Item | Status |
|---|---|
| Answer keys never sent to the browser | Checked in code: the public page has no reference to `mcq_answer_keys` or admin RPCs (`check_cutover.py`). `start_exam` returns id/question/options only. |
| Grading only on the server | By design in `submit_exam`; the browser sends `{question_id: option_index}` only. |
| Exam window / attempt limit on the server | In `start_exam`; **verify with smoke tests 3-6 on staging**. |
| `/admin/*` headers block framing | Unchanged and checked. |
| step30 / step33 lockdown still holds | Checked statically: step38 grants nothing to `anon`, revokes every function from public/anon, internal helpers are not callable by students, `mcq_questions` / `mcq_answer_keys` have admin-only policies. step31's default grants to `authenticated` are still gated by RLS. **Not proven against the live database - run the verification SQL.** |

## Still open (not part of Phase 4)
* Resumed attempts show questions in `pos` order even when "shuffle questions" is on (fix in SQL: store the order on `mcq_attempts`).
* Roll/section roster screen (needs your decision; results already show class/roll if `student_flags` has them).
* Real-phone and small-screen visual check of the new student and admin screens.

## Checks you can re-run
`python3 tests_mcq_phase4/check_cutover.py` (26 checks), `python3 tests_mcq_phase3/e2e_admin.py` (67), `node tests_mcq_phase3/test_pure.js` (20), `sql/_tests_step47/` through `sql/_tests_step54/` on a scratch PostgreSQL (never production; `_tests_step38/` was retired to `archive/mcq-legacy/retired-tests/_tests_step38/`).
