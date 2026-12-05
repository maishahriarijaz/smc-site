\set ON_ERROR_STOP 0
\pset tuples_only on
delete from mcq_attempts;
create temp table qid as select id, q from mcq_questions where exam_id='11111111-1111-1111-1111-111111111111';
grant select on qid to authenticated;
set role authenticated; select set_config('request.jwt.sub','00000000-0000-0000-0000-0000000000b1',false) \gset
select start_exam('11111111-1111-1111-1111-111111111111')->>'ok' as started;
\echo T11 submit Q1 right(0), Q2 wrong(0 vs key1), Q3 wrong(0 vs key2); neg=1 floor_zero => raw -1 floored to 0:
select submit_exam((select id from mcq_attempts limit 1),(select jsonb_object_agg(id::text,0) from qid));
\echo T12 double submit must FAIL (ok:false):
select submit_exam((select id from mcq_attempts limit 1),'{}'::jsonb)->>'ok';
\echo T13 attempt limit (max 1) -> code limit:
select start_exam('11111111-1111-1111-1111-111111111111')->>'code';
\echo T14 review available (after_submit and attempts used):
select exam_review((select id from mcq_attempts limit 1))->>'available';
select jsonb_array_length(exam_review((select id from mcq_attempts limit 1))->'items') as review_items;
\echo T15 student cannot see other users attempts (S2 sees 0):
reset role; set role authenticated; select set_config('request.jwt.sub','00000000-0000-0000-0000-0000000000b2',false) \gset
select 'S2 sees attempts='||count(*) from mcq_attempts;
\echo T16 wrong-type answers are ignored (not crash):
reset role; update mcq_exams set max_attempts=3, floor_zero=false where id='11111111-1111-1111-1111-111111111111'; set role authenticated; select set_config('request.jwt.sub','00000000-0000-0000-0000-0000000000b2',false) \gset
select start_exam('11111111-1111-1111-1111-111111111111')->>'ok';
select submit_exam((select id from mcq_attempts where user_id='00000000-0000-0000-0000-0000000000b2' limit 1),'{"zzz":"abc","1":99}'::jsonb);
\echo T17 not-floored negative: all-wrong => -2 (neg=1):
select start_exam('11111111-1111-1111-1111-111111111111')->>'ok';
select submit_exam((select id from mcq_attempts where user_id='00000000-0000-0000-0000-0000000000b2' and submitted_at is null limit 1),
  (select jsonb_object_agg(id::text, 3) from qid));
\echo T18 review while retry still possible (used 2 of 3) must be unavailable:
select exam_review((select id from mcq_attempts where user_id='00000000-0000-0000-0000-0000000000b2' order by submitted_at desc limit 1))->>'available';
\echo T19 tab-switch log:
select start_exam('11111111-1111-1111-1111-111111111111')->>'ok';
select log_exam_warning((select id from mcq_attempts where user_id='00000000-0000-0000-0000-0000000000b2' and submitted_at is null)) ;
select log_exam_warning((select id from mcq_attempts where user_id='00000000-0000-0000-0000-0000000000b2' and submitted_at is null)) ;
select log_exam_warning((select id from mcq_attempts where user_id='00000000-0000-0000-0000-0000000000b2' and submitted_at is null)) ;
\echo T20 autosave draft then stale finalize through admin results (backdate start):
select save_exam_progress((select id from mcq_attempts where user_id='00000000-0000-0000-0000-0000000000b2' and submitted_at is null),
  (select jsonb_build_object((select id::text from qid where q='Q1'),0));
reset role;
update mcq_attempts set started_at = now() - interval '2 hours' where submitted_at is null;
set role authenticated; select set_config('request.jwt.sub','00000000-0000-0000-0000-0000000000a1',false) \gset
select name, score, correct, auto_closed, warns, flagged from admin_exam_results('11111111-1111-1111-1111-111111111111') order by submitted_at;
\echo T21 question stats:
select pos, q, right_n, wrong_n, skipped_n, pct_right from admin_exam_question_stats('11111111-1111-1111-1111-111111111111');
\echo T22 wrong-key fix + regrade:
update mcq_answer_keys set correct=3 where question_id=(select id from qid where q='Q2');
select admin_regrade_exam('11111111-1111-1111-1111-111111111111');
\echo T23 live: not running -> code live_not_running; then start -> ok; status; end:
select set_config('request.jwt.sub','00000000-0000-0000-0000-0000000000b1',false) \gset
select start_exam('22222222-2222-2222-2222-222222222222')->>'code';
select set_config('request.jwt.sub','00000000-0000-0000-0000-0000000000a1',false) \gset
select admin_live_start('22222222-2222-2222-2222-222222222222')->>'ok';
select set_config('request.jwt.sub','00000000-0000-0000-0000-0000000000b1',false) \gset
select start_exam('22222222-2222-2222-2222-222222222222')->>'ok';
select (live_exam_status('22222222-2222-2222-2222-222222222222')->>'state') as state, (live_exam_status('22222222-2222-2222-2222-222222222222')->>'seconds_left')::int between 290 and 300 as clock_ok;
select get_mcq_catalog()->0->>'title';
reset role;
\echo T24 anon cannot execute anything:
set role anon;
select start_exam('11111111-1111-1111-1111-111111111111');
select get_mcq_catalog();
reset role;
\echo T25 concurrent-start safety (advisory lock present):
select prosrc ~ 'pg_advisory_xact_lock' from pg_proc where proname='start_exam';
