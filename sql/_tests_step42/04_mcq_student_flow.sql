begin;
insert into auth.users(id,email,raw_app_meta_data) values
 ('22222222-2222-2222-2222-222222222222','s9@t.local','{"provider":"google"}'),
 ('44444444-4444-4444-4444-444444444444','s10@t.local','{"provider":"google"}');
update public.profiles set name='Nine', phone='01700000012', cls='Class 9', division='Dhaka', dist='Dhaka', onboarded_at=now() where id='22222222-2222-2222-2222-222222222222';
update public.profiles set name='Ten', phone='01700000013', cls='  class   10 ', division='Dhaka', dist='Dhaka', onboarded_at=now() where id='44444444-4444-4444-4444-444444444444';
insert into public.mcq_exams(id,title,class_name,duration_min,max_attempts,neg_mark,published,exam_type,shuffle_q,review_mode,starts_at,ends_at)
 values ('aaaaaaaa-0000-0000-0000-000000000001','Exam 9','Class 9',30,1,0.25,false,'scheduled',true,'after_submit', now()-interval '1 hour', now()+interval '1 day'),
        ('aaaaaaaa-0000-0000-0000-000000000002','Exam 10','Class 10',30,1,0,false,'scheduled',false,'never', now()-interval '1 hour', now()+interval '1 day'),
        ('aaaaaaaa-0000-0000-0000-000000000003','Future 9','Class 9',30,1,0,false,'scheduled',false,'never', now()+interval '3 days', now()+interval '4 days');
insert into public.mcq_questions(id,exam_id,pos,q,options) values
 ('bbbbbbbb-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000001',1,'Q1','["a","b","c","d"]'),
 ('bbbbbbbb-0000-0000-0000-000000000002','aaaaaaaa-0000-0000-0000-000000000001',2,'Q2','["a","b","c","d"]'),
 ('bbbbbbbb-0000-0000-0000-000000000003','aaaaaaaa-0000-0000-0000-000000000001',3,'Q3','["a","b","c","d"]'),
 ('bbbbbbbb-0000-0000-0000-000000000004','aaaaaaaa-0000-0000-0000-000000000002',1,'Q10','["a","b"]');
insert into public.mcq_answer_keys values ('bbbbbbbb-0000-0000-0000-000000000001',0),('bbbbbbbb-0000-0000-0000-000000000002',1),('bbbbbbbb-0000-0000-0000-000000000003',2),('bbbbbbbb-0000-0000-0000-000000000004',1);

update public.mcq_exams set published = true where id in ('aaaaaaaa-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000002');
update public.mcq_questions set exam_id=exam_id;
insert into public.mcq_questions(id,exam_id,pos,q,options) values ('bbbbbbbb-0000-0000-0000-000000000005','aaaaaaaa-0000-0000-0000-000000000003',1,'F1','["a","b"]');
insert into public.mcq_answer_keys values ('bbbbbbbb-0000-0000-0000-000000000005',0);
update public.mcq_exams set published = true where id='aaaaaaaa-0000-0000-0000-000000000003';
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',true) \gset
\echo '--- catalog for a Class 9 student (expect Exam 9 + Future 9, not Exam 10)'
select string_agg(e->>'title', ', ' order by e->>'title') as catalog from jsonb_array_elements(public.get_mcq_catalog()) e;
\echo '--- start, autosave, 3 warnings, submit with real answers'
select public.start_exam('aaaaaaaa-0000-0000-0000-000000000001')::text as started \gset
select (:'started'::jsonb)->>'ok' as start_ok, jsonb_array_length((:'started'::jsonb)->'questions') as qn;
select id as att from public.mcq_attempts \gset
select (public.save_exam_progress(:'att', '{"bbbbbbbb-0000-0000-0000-000000000001":0}'::jsonb))->>'ok' as autosave_ok;
select public.log_exam_warning(:'att')::text as w1;
select public.log_exam_warning(:'att')::text as w2;
-- the real client sends its latest answers with the warning (step46/53); the 3rd warning auto-submits with them
select public.log_exam_warning(:'att', '{"bbbbbbbb-0000-0000-0000-000000000001":0,"bbbbbbbb-0000-0000-0000-000000000002":1,"bbbbbbbb-0000-0000-0000-000000000003":0}'::jsonb)::text as w3;
select (public.submit_exam(:'att','{"bbbbbbbb-0000-0000-0000-000000000001":0,"bbbbbbbb-0000-0000-0000-000000000002":1,"bbbbbbbb-0000-0000-0000-000000000003":0}'::jsonb))::text as submit_after_3_warnings;
\echo '--- second attempt must be refused (max_attempts=1)'
select (public.start_exam('aaaaaaaa-0000-0000-0000-000000000001'))->>'ok' as second_start_ok;
\echo '--- Class 10 student with messy spacing/case sees Exam 10'
select set_config('request.jwt.claim.sub','44444444-4444-4444-4444-444444444444',true) \gset
select string_agg(e->>'title', ', ') as catalog10 from jsonb_array_elements(public.get_mcq_catalog()) e;
\echo '--- future exam cannot be started early'
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',true) \gset
select public.start_exam('aaaaaaaa-0000-0000-0000-000000000003')::text as future_start;
reset role;
select score, correct, wrong, skipped, warns, flagged from public.mcq_attempts where submitted_at is not null;
rollback;
