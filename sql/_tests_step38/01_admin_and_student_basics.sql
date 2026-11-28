\set ON_ERROR_STOP 0
\pset tuples_only on
insert into auth.users values ('00000000-0000-0000-0000-0000000000a1','admin@x'),('00000000-0000-0000-0000-0000000000b1','s1@x'),('00000000-0000-0000-0000-0000000000b2','s2@x');
insert into public.profiles(id,role,name,email) values
 ('00000000-0000-0000-0000-0000000000a1','admin','Admin','admin@x'),
 ('00000000-0000-0000-0000-0000000000b1','student','Stu One','s1@x'),
 ('00000000-0000-0000-0000-0000000000b2','student','Stu Two','s2@x');

-- ===== ADMIN =====
set role authenticated; select set_config('request.jwt.sub','00000000-0000-0000-0000-0000000000a1',false);
insert into mcq_exams(id,title,class_name,subject,duration_min,max_attempts,neg_mark,floor_zero,review_mode)
 values ('11111111-1111-1111-1111-111111111111','Exam A','9','Math',30,1,1,true,'after_submit');
\echo T1 publish-empty must FAIL:
update mcq_exams set published=true where id='11111111-1111-1111-1111-111111111111';
\echo T2 bad key index must FAIL:
select admin_save_question('11111111-1111-1111-1111-111111111111',null,'Q?','["a","b"]'::jsonb,5);
\echo T3 one option must FAIL:
select admin_save_question('11111111-1111-1111-1111-111111111111',null,'Q?','["a"]'::jsonb,0);
\echo T4 import with a bad row must roll back ALL (expect 0 questions after):
select admin_import_questions('11111111-1111-1111-1111-111111111111','[{"q":"ok","options":["a","b"],"correct":0},{"q":"bad","options":["a","b"],"correct":9}]'::jsonb);
select 'questions after failed import = '||count(*) from mcq_questions;
\echo T5 good import of 3:
select admin_import_questions('11111111-1111-1111-1111-111111111111','[{"q":"Q1","options":["a","b","c","d"],"correct":0,"explanation":"e1"},{"q":"Q2","options":["a","b","c","d"],"correct":1},{"q":"Q3","options":["a","b","c","d"],"correct":2}]'::jsonb);
update mcq_exams set published=true where id='11111111-1111-1111-1111-111111111111';
select 'published = '||published from mcq_exams where id='11111111-1111-1111-1111-111111111111';
reset role;
-- live exam (separate)
insert into mcq_exams(id,title,exam_type,duration_min) values ('22222222-2222-2222-2222-222222222222','Live L','live',5);
set role authenticated; select set_config('request.jwt.sub','00000000-0000-0000-0000-0000000000a1',false);
select admin_save_question('22222222-2222-2222-2222-222222222222',null,'LQ','["x","y"]'::jsonb,1);
update mcq_exams set published=true where id='22222222-2222-2222-2222-222222222222';
reset role;

-- ===== STUDENT 1 =====
set role authenticated; select set_config('request.jwt.sub','00000000-0000-0000-0000-0000000000b1',false);
\echo T6 student cannot read questions/keys directly (expect 0 rows each):
select 'q rows='||count(*) from mcq_questions; select 'key rows='||count(*) from mcq_answer_keys;
\echo T7 student calling admin RPC must FAIL (42501):
select admin_save_question('11111111-1111-1111-1111-111111111111',null,'hack','["a","b"]'::jsonb,0);
select admin_regrade_exam('11111111-1111-1111-1111-111111111111');
select admin_exam_results('11111111-1111-1111-1111-111111111111');
\echo T8 start_exam; response must not contain answer keys:
select (start_exam('11111111-1111-1111-1111-111111111111')::text ~ 'correct') as leaks_key, (start_exam('11111111-1111-1111-1111-111111111111')->>'resumed') as resumed_on_second_call;
\echo T9 only ONE attempt row after double start (resume works):
select 'attempts='||count(*) from mcq_attempts where user_id='00000000-0000-0000-0000-0000000000b1';
\echo T10 review before submit unavailable / draft save:
select save_exam_progress((select id from mcq_attempts limit 1),'{"x":1}'::jsonb);
\echo T11 submit: 1 right, 2 wrong, neg=1, floor_zero => expect score 0, correct 1 wrong 2:
select submit_exam((select id from mcq_attempts limit 1),
  (select jsonb_object_agg(q.id::text, case q.q when 'Q1' then 0 when 'Q2' then 0 else 0 end) from (select id,q from mcq_questions) q));
reset role;
