Scratch-database tests for step47 (v35 Part 2). Never run on production.

    PGHOST=/tmp PGPORT=5544 PGUSER=postgres ./run_scratch.sh      # builds the DB, applies step1..47, runs everything

`00_supabase_stub.sql` fakes the few Supabase pieces the migrations need (roles, `auth.users`, `auth.uid()`).
`01_scheduled_audience.sql` is self-checking (every check raises `FAIL: ...` and stops on a wrong result). It covers:
the schedule/audience triggers, the student catalogue (public vs course vs class filter, states, countdown numbers,
order), start_exam (not enrolled, early start, resume, attempt limit, late joiner, unscheduled legacy exam),
exam_review (the step46 bug), exam_ranking, row-level security, the delete guard and schedule lock, get_public_site,
admin_exam_list and the function grants.
