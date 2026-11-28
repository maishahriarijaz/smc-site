-- Step 51 exam-engine tests. Scratch database ONLY (creates users/exams; ends with ROLLBACK).
-- Run after step1..step51:   psql "$SCRATCH_DB_URL" -f 01_exam_hardening.sql | grep -E "PASS|FAIL"
\set ON_ERROR_STOP 0
begin;
insert into auth.users(id,email,raw_app_meta_data) values
 ('11111111-1111-1111-1111-111111111111','admin@t.local','{"provider":"google"}'),
 ('22222222-2222-2222-2222-222222222222','a@t.local','{"provider":"google"}'),
 ('44444444-4444-4444-4444-444444444444','b@t.local','{"provider":"google"}');
update public.profiles set role='admin', onboarded_at=now() where id='11111111-1111-1111-1111-111111111111';
update public.profiles set name='Alice', phone='01700000012', cls='Class 9', division='Dhaka', dist='Dhaka', onboarded_at=now() where id='22222222-2222-2222-2222-222222222222';
update public.profiles set name='Bob',   phone='01700000013', cls='Class 9', division='Dhaka', dist='Dhaka', onboarded_at=now() where id='44444444-4444-4444-4444-444444444444';

-- review_mode is deliberately NOT given: the column default is what is under test (X1)
insert into public.mcq_exams(id,title,duration_min,max_attempts,neg_mark,published,exam_type,shuffle_q,starts_at,ends_at) values
 ('aaaaaaaa-5100-0000-0000-000000000001','E1',30,1,0.25,false,'scheduled',false, now()-interval '1 hour', now()+interval '1 day'),
 ('aaaaaaaa-5100-0000-0000-000000000002','E2',30,1,0,false,'scheduled',false, now()-interval '1 hour', now()+interval '1 day'),
 ('aaaaaaaa-5100-0000-0000-000000000004','E4',30,1,0,false,'scheduled',false, now()-interval '1 hour', now()+interval '1 day');
insert into public.mcq_questions(id,exam_id,pos,q,options) values
 ('bbbbbbbb-5100-0000-0000-000000000001','aaaaaaaa-5100-0000-0000-000000000001',1,'Q1','["a","b","c","d"]'),
 ('bbbbbbbb-5100-0000-0000-000000000002','aaaaaaaa-5100-0000-0000-000000000001',2,'Q2','["a","b","c","d"]'),
 ('bbbbbbbb-5100-0000-0000-000000000003','aaaaaaaa-5100-0000-0000-000000000001',3,'Q3','["a","b","c","d"]'),
 ('bbbbbbbb-5100-0000-0000-000000000004','aaaaaaaa-5100-0000-0000-000000000002',1,'Q4','["a","b","c","d"]'),
 ('bbbbbbbb-5100-0000-0000-000000000005','aaaaaaaa-5100-0000-0000-000000000002',2,'Q5','["a","b","c","d"]'),
 ('bbbbbbbb-5100-0000-0000-000000000006','aaaaaaaa-5100-0000-0000-000000000004',1,'Q6','["a","b","c","d"]'),
 ('bbbbbbbb-5100-0000-0000-000000000007','aaaaaaaa-5100-0000-0000-000000000004',2,'Q7','["a","b","c","d"]');
insert into public.mcq_answer_keys values
 ('bbbbbbbb-5100-0000-0000-000000000001',0),('bbbbbbbb-5100-0000-0000-000000000002',1),('bbbbbbbb-5100-0000-0000-000000000003',2),
 ('bbbbbbbb-5100-0000-0000-000000000004',0),('bbbbbbbb-5100-0000-0000-000000000005',1),
 ('bbbbbbbb-5100-0000-0000-000000000006',3),('bbbbbbbb-5100-0000-0000-000000000007',1);
update public.mcq_exams set published = true where id::text like 'aaaaaaaa-5100%';

\echo '--- X1: new exams must not reveal the answer key while the window is open (default review_mode)'
select case when (select review_mode from public.mcq_exams where id='aaaaaaaa-5100-0000-0000-000000000001') = 'after_end'
            then 'PASS' else 'FAIL' end || ' X1 default review_mode=' ||
       (select review_mode from public.mcq_exams where id='aaaaaaaa-5100-0000-0000-000000000001') as x1;

\echo '--- E1: Alice starts, autosaves Q1=0, then submits trying to change Q1 to 2 (locked) with Q2,Q3 right'
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',true) \gset
select (public.start_exam('aaaaaaaa-5100-0000-0000-000000000001'))->>'attempt' as att1 \gset
select (public.save_exam_progress(:'att1'::uuid,'{"bbbbbbbb-5100-0000-0000-000000000001":0}'::jsonb))->>'ok' as save1 \gset
select (public.submit_exam(:'att1'::uuid,'{"bbbbbbbb-5100-0000-0000-000000000001":2,"bbbbbbbb-5100-0000-0000-000000000002":1,"bbbbbbbb-5100-0000-0000-000000000003":2}'::jsonb))::text as sub1 \gset
select case when (:'sub1'::jsonb->>'correct') = '3' and (:'sub1'::jsonb->>'ok') = 'true' then 'PASS' else 'FAIL' end
       || ' R1 answer lock keeps the autosaved Q1 (correct=' || (:'sub1'::jsonb->>'correct') || ')' as r1;

\echo '--- X2: a final submit whose reply was lost can be repeated and returns the same result'
select coalesce((public.submit_exam(:'att1'::uuid,'{}'::jsonb))::text, 'null') as sub1b \gset
select case when (:'sub1b'::jsonb->>'ok') = 'true' and (:'sub1b'::jsonb->>'score') = (:'sub1'::jsonb->>'score')
            then 'PASS' else 'FAIL' end || ' X2 repeat submit -> ' || :'sub1b' as x2;

\echo '--- X6: ranking is for students who finished (or after the window), not for outsiders mid-exam'
select set_config('request.jwt.claim.sub','44444444-4444-4444-4444-444444444444',true) \gset
select count(*) as bob_rows from public.exam_ranking('aaaaaaaa-5100-0000-0000-000000000001') \gset
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',true) \gset
select count(*) as alice_rows from public.exam_ranking('aaaaaaaa-5100-0000-0000-000000000001') \gset
select case when :'bob_rows' = '0' and :'alice_rows' = '1' then 'PASS' else 'FAIL' end
       || ' X6 ranking rows: Bob (not finished)=' || :'bob_rows' || ', Alice (finished)=' || :'alice_rows' as x6;

\echo '--- X8: answer review follows the admin setting; default waits for the window to end'
select (public.exam_review(:'att1'::uuid))->>'available' as rev_default \gset
reset role;
update public.mcq_exams set review_mode='after_submit' where id='aaaaaaaa-5100-0000-0000-000000000001';
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',true) \gset
select (public.exam_review(:'att1'::uuid))->>'available' as rev_explicit \gset
select case when :'rev_default' = 'false' and :'rev_explicit' = 'true' then 'PASS' else 'FAIL' end
       || ' X8 default=' || :'rev_default' || ', explicit after_submit=' || :'rev_explicit' as x8;
reset role;

\echo '--- X3: an attempt abandoned past its deadline is graded from the draft and shows in results/ranking'
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',true) \gset
select (public.start_exam('aaaaaaaa-5100-0000-0000-000000000002'))->>'attempt' as att2 \gset
select (public.save_exam_progress(:'att2'::uuid,'{"bbbbbbbb-5100-0000-0000-000000000004":0,"bbbbbbbb-5100-0000-0000-000000000005":1}'::jsonb))->>'ok' as save2 \gset
reset role;
update public.mcq_attempts set started_at = now() - interval '2 hours' where id = :'att2'::uuid;
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',true) \gset
select count(*) filter (where exam_id='aaaaaaaa-5100-0000-0000-000000000002' and score = 2) as mine from public.my_exam_results() \gset
select count(*) as rk from public.exam_ranking('aaaaaaaa-5100-0000-0000-000000000002') \gset
select coalesce((select e->'my_last'->>'score' from jsonb_array_elements(public.get_mcq_catalog()) e where e->>'title'='E2'),'none') as cat_score \gset
reset role;
select case when :'mine' = '1' and :'rk' = '1' and :'cat_score' = '2' then 'PASS' else 'FAIL' end
       || ' X3 abandoned attempt: in my results=' || :'mine' || ', in ranking=' || :'rk' || ', catalog score=' || :'cat_score' as x3;

\echo '--- E4: Bob starts, then junk answers'
set local role authenticated;
select set_config('request.jwt.claim.sub','44444444-4444-4444-4444-444444444444',true) \gset
select (public.start_exam('aaaaaaaa-5100-0000-0000-000000000004'))->>'attempt' as att4 \gset
select (public.save_exam_progress(:'att4'::uuid,
   '{"bogus":1,"bbbbbbbb-5100-0000-0000-000000000006":99,"bbbbbbbb-5100-0000-0000-000000000007":{"a":1},"not-a-uuid":"x","bbbbbbbb-5100-0000-0000-000000000099":1}'::jsonb))->>'ok' as save4 \gset
reset role;
select count(*) as junk_keys from public.mcq_attempts a, jsonb_object_keys(a.draft) k where a.id = :'att4'::uuid \gset
select case when :'junk_keys' = '0' then 'PASS' else 'FAIL' end || ' X4 junk answers stored in draft: ' || :'junk_keys' as x4;
set local role authenticated;
select set_config('request.jwt.claim.sub','44444444-4444-4444-4444-444444444444',true) \gset
select (public.save_exam_progress(:'att4'::uuid,'{"bbbbbbbb-5100-0000-0000-000000000006":3}'::jsonb))->>'ok' as save4b \gset
reset role;
select case when :'save4b'='true' and (select draft->>'bbbbbbbb-5100-0000-0000-000000000006' from public.mcq_attempts where id=:'att4'::uuid) = '3'
            then 'PASS' else 'FAIL' end || ' R2 a valid answer is still saved after junk was ignored' as r2;

\echo '--- X5: an absurdly large submit payload is refused'
set local role authenticated;
select set_config('request.jwt.claim.sub','44444444-4444-4444-4444-444444444444',true) \gset
select coalesce((public.submit_exam(:'att4'::uuid, (select jsonb_object_agg('k'||g, 1) from generate_series(1,30000) g)))->>'ok','null') as big4 \gset
reset role;
select case when :'big4' = 'false' and (select submitted_at is null from public.mcq_attempts where id=:'att4'::uuid)
            then 'PASS' else 'FAIL' end || ' X5 oversize submit ok=' || :'big4' as x5;

\echo '--- R3: nobody can touch someone else''s attempt'
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',true) \gset
select (public.save_exam_progress(:'att4'::uuid,'{"bbbbbbbb-5100-0000-0000-000000000006":0}'::jsonb))->>'ok' as cross_save \gset
select (public.submit_exam(:'att4'::uuid,'{}'::jsonb))->>'ok' as cross_sub \gset
reset role;
select case when :'cross_save' = 'false' and :'cross_sub' = 'false' and (select submitted_at is null from public.mcq_attempts where id=:'att4'::uuid)
            then 'PASS' else 'FAIL' end || ' R3 cross-user save/submit refused' as r3;

\echo '--- R4: a submit that arrives long after the deadline grades only the saved draft'
reset role;
update public.mcq_attempts set started_at = now() - interval '31 minutes' where id = :'att4'::uuid;
set local role authenticated;
select set_config('request.jwt.claim.sub','44444444-4444-4444-4444-444444444444',true) \gset
select (public.submit_exam(:'att4'::uuid,'{"bbbbbbbb-5100-0000-0000-000000000007":1}'::jsonb))::text as late4 \gset
reset role;
select case when (:'late4'::jsonb->>'correct') = '1' and (:'late4'::jsonb->>'late') = 'true' then 'PASS' else 'FAIL' end
       || ' R4 late submit graded from draft only (correct=' || (:'late4'::jsonb->>'correct') || ', late=' || (:'late4'::jsonb->>'late') || ')' as r4;
rollback;
