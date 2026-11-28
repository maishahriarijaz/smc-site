-- Step 53 audit & integrity attack tests. Scratch database ONLY (ends with ROLLBACK).
-- Run after step1..step53: psql "$SCRATCH_DB_URL" -f 01_audit_integrity.sql | grep -E "PASS|FAIL"
\set ON_ERROR_STOP 0
begin;
insert into auth.users(id,email,raw_app_meta_data) values
 ('11111111-1111-1111-1111-111111111111','admin@t.local','{"provider":"google"}'),
 ('22222222-2222-2222-2222-222222222222','a@t.local','{"provider":"google"}'),
 ('44444444-4444-4444-4444-444444444444','b@t.local','{"provider":"google"}');
update public.profiles set role='admin', onboarded_at=now() where id='11111111-1111-1111-1111-111111111111';
update public.profiles set name='Alice', phone='01700000051', cls='Class 9', division='Dhaka', dist='Dhaka', onboarded_at=now() where id='22222222-2222-2222-2222-222222222222';
update public.profiles set name='Bob',   phone='01700000052', cls='Class 9', division='Dhaka', dist='Dhaka', onboarded_at=now() where id='44444444-4444-4444-4444-444444444444';

insert into public.courses(id,title,price,status) values ('c53','Course 53',1000,'published');
insert into public.books(id,title,status,price,stock) values ('bk53','Book 53','pub',200,50);
insert into public.enrollments(user_id,course_id,source) values ('22222222-2222-2222-2222-222222222222','c53','payment');
update public.gw_settings set origins='["https://example.com"]'::jsonb, demo=false where id;

insert into public.mcq_exams(id,title,duration_min,max_attempts,neg_mark,published,exam_type,shuffle_q,starts_at,ends_at) values
 ('aaaaaaaa-5300-0000-0000-000000000001','E53',30,1,0,false,'scheduled',false, now()-interval '1 hour', now()+interval '1 day');
insert into public.mcq_questions(id,exam_id,pos,q,options) values
 ('bbbbbbbb-5300-0000-0000-000000000001','aaaaaaaa-5300-0000-0000-000000000001',1,'Q1','["a","b","c","d"]'),
 ('bbbbbbbb-5300-0000-0000-000000000002','aaaaaaaa-5300-0000-0000-000000000001',2,'Q2','["a","b","c","d"]');
insert into public.mcq_answer_keys values
 ('bbbbbbbb-5300-0000-0000-000000000001',0),('bbbbbbbb-5300-0000-0000-000000000002',1);
update public.mcq_exams set published=true where id='aaaaaaaa-5300-0000-0000-000000000001';

\echo '--- S1: log_exam_warning MUST NOT accept late answers past mcq_deadline + 3s'
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',true) \gset
select (public.start_exam('aaaaaaaa-5300-0000-0000-000000000001'))->>'attempt' as att53 \gset
select (public.save_exam_progress(:'att53'::uuid,'{"bbbbbbbb-5300-0000-0000-000000000001":0}'::jsonb))->>'ok' as sv53 \gset
reset role;
update public.mcq_attempts set started_at = now() - interval '35 minutes' where id = :'att53'::uuid;
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',true) \gset
select (public.log_exam_warning(:'att53'::uuid,'{"bbbbbbbb-5300-0000-0000-000000000002":1}'::jsonb))::text as w53 \gset
reset role;
select case when (:'w53'::jsonb->>'ok') = 'false' and (:'w53'::jsonb->>'code') = 'ended'
             and (select correct from public.mcq_attempts where id = :'att53'::uuid) = 1
             and (select submitted_at is not null from public.mcq_attempts where id = :'att53'::uuid)
             and (select seconds <= 1800 from public.mcq_attempts where id = :'att53'::uuid)
            then 'PASS' else 'FAIL' end || ' S1 late log_exam_warning refused and settled from draft only: ' || :'w53' as s1;

\echo '--- S2: blocked student cannot access curriculum, dashboard courses, catalog, or course orders'
insert into public.student_flags(user_id, blocked) values ('22222222-2222-2222-2222-222222222222', true);
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',true) \gset
select jsonb_array_length((public.get_my_dashboard())->'courses') as blk_courses,
       ((public.get_my_dashboard())->'profile'->>'blocked') as blk_flag,
       jsonb_array_length(public.get_mcq_catalog()) as blk_cat,
       (public.create_course_order('c53','bKash','01700000051',null))->>'code' as blk_ord \gset
do $$ begin
  perform public.get_my_curriculum(null);
  raise notice 'FAIL S2b blocked student read curriculum';
exception when insufficient_privilege then
  raise notice 'PASS S2b blocked student denied get_my_curriculum';
end $$;
reset role;
select case when :'blk_courses' = '0' and :'blk_flag' = 'true' and :'blk_cat' = '0' and :'blk_ord' = 'blocked'
            then 'PASS' else 'FAIL' end || ' S2a blocked student locked out of dashboard/catalog/orders' as s2a;

\echo '--- S3: is_student_blocked() internal helper is not callable by API roles'
set local role authenticated;
do $$ begin
  perform public.is_student_blocked('22222222-2222-2222-2222-222222222222');
  raise notice 'FAIL S3 is_student_blocked callable by authenticated';
exception when insufficient_privilege then
  raise notice 'PASS S3 is_student_blocked revoked from authenticated';
end $$;
reset role;

\echo '--- S4: gw_admin_set_payment refuses to verify payment on a cancelled order'
set local role authenticated;
select set_config('request.jwt.claim.sub','44444444-4444-4444-4444-444444444444',true) \gset
select (public.create_course_order('c53','bKash','01700000052',null))->>'id' as oid4 \gset
select (public.gw_create_intent('course',:'oid4','https://example.com/#pay'))->>'ref' as ref4 \gset
select (public.gw_submit_payment(jsonb_build_object('ref',:'ref4','method','bKash','trx','CANCEL5399','amount','1000','return_url','https://example.com/#pay')))->>'ok' as sub4 \gset
reset role;
select id as pid4 from public.gw_payments where ref = :'ref4' \gset
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',true) \gset
select public.admin_set_order_status(:'oid4','failed') \gset
select (public.gw_admin_set_payment(:'pid4'::uuid,'verified'))->>'error' as ver4 \gset
reset role;
select case when :'sub4' = 'true' and :'ver4' = 'order_closed' then 'PASS' else 'FAIL' end
       || ' S4 verify on cancelled order refused: ' || coalesce(:'ver4', 'null') as s4;

\echo '--- S5: multi-use coupon refund on 100% replacement deletes only ONE coupon_uses row'
insert into public.courses(id,title,price,status) values ('c53b','Course 53b',1000,'published');
insert into public.coupons(code,percent,max_uses,per_user) values ('MULTI10',10,10,5), ('FREE100',100,10,5);
insert into public.coupon_uses(code,user_id) values ('MULTI10','44444444-4444-4444-4444-444444444444');
update public.coupons set used=1 where code='MULTI10';
set local role authenticated;
select set_config('request.jwt.claim.sub','44444444-4444-4444-4444-444444444444',true) \gset
select (public.create_course_order('c53b','bKash','01700000052','MULTI10'))->>'id' as oid5 \gset
select (public.create_course_order('c53b','bKash','01700000052','FREE100'))->>'free' as free5 \gset
reset role;
select case when :'free5' = 'true'
             and (select count(*) from public.coupon_uses where code='MULTI10' and user_id='44444444-4444-4444-4444-444444444444') = 1
            then 'PASS' else 'FAIL' end || ' S5 multi-use prior redemption preserved on 100%-off replacement' as s5;

\echo '--- S6: invalid book-order payloads do not burn per-phone or global book_all quota, and COD ignores p_trx'
select set_config('request.headers','{"x-forwarded-for":"5.5.5.5"}',true);
do $$ declare i int; begin
  for i in 1..15 loop
    perform public.create_book_order('x','badphone','Dhaka','short','[]'::jsonb,'COD');
  end loop;
end $$;
select (public.create_book_order('Valid Guest','01799887766','Dhaka','House 9, Road 4, Mirpur','[{"id":"bk53","qty":1}]'::jsonb,'COD','BOGUSTRX99'))::text as bk53r \gset
select case when (:'bk53r'::jsonb->>'ok') = 'true'
             and (select count(*) from public.abuse_log where kind='book_all') = 1
             and (select trx_id is null from public.book_orders where id = (:'bk53r'::jsonb->>'id'))
            then 'PASS' else 'FAIL' end || ' S6 bad payloads skip book_all & COD stores null trx_id' as s6;

\echo '--- S7: complete_onboarding clears smc.onb transaction setting after returning'
set local role authenticated;
select set_config('request.jwt.claim.sub','44444444-4444-4444-4444-444444444444',true) \gset
select public.complete_onboarding('Bob Updated','01700000052','Dhaka','Dhaka','Class 9',true) \gset
select coalesce(current_setting('smc.onb', true), '') as onb_after \gset
reset role;
select case when :'onb_after' = '' then 'PASS' else 'FAIL' end || ' S7 smc.onb cleared after complete_onboarding' as s7;

rollback;
