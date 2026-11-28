\set ON_ERROR_STOP 0
\pset tuples_only on
create temp table qid as select id, q from mcq_questions where exam_id='11111111-1111-1111-1111-111111111111';
grant select on qid to authenticated;
delete from mcq_attempts where exam_id='11111111-1111-1111-1111-111111111111';
update mcq_exams set max_attempts=5 where id='11111111-1111-1111-1111-111111111111';
set role authenticated; select set_config('request.jwt.sub','00000000-0000-0000-0000-0000000000b2',false) \gset
select start_exam('11111111-1111-1111-1111-111111111111')->>'ok';
\echo T20 autosave Q1 correct then abandon; backdate; admin results must auto-close and grade the draft (expect score 1, auto_closed t):
select save_exam_progress((select id from mcq_attempts where user_id='00000000-0000-0000-0000-0000000000b2' and submitted_at is null), (select jsonb_build_object((select id::text from qid where q='Q1'),0)));
reset role;
update mcq_attempts set started_at = now() - interval '2 hours' where submitted_at is null and exam_id='11111111-1111-1111-1111-111111111111';
set role authenticated; select set_config('request.jwt.sub','00000000-0000-0000-0000-0000000000a1',false) \gset
select name, score, correct, auto_closed from admin_exam_results('11111111-1111-1111-1111-111111111111');
\echo T21 stats:
select pos, q, right_n, wrong_n, skipped_n, pct_right from admin_exam_question_stats('11111111-1111-1111-1111-111111111111');
\echo T22 change Q1 key to 1 then regrade (draft answer 0 was right, now wrong => changed 1, score 0):
update mcq_answer_keys set correct=1 where question_id=(select id from qid where q='Q1');
select admin_regrade_exam('11111111-1111-1111-1111-111111111111');
select name, score, correct from admin_exam_results('11111111-1111-1111-1111-111111111111');
