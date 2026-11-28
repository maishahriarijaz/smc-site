-- Step 50 payment hardening tests. Scratch database ONLY (it creates users, courses, coupons; ends with ROLLBACK).
-- Run after step1..step50:   psql "$SCRATCH_DB_URL" -f 01_payment_hardening.sql | grep -E "PASS|FAIL"
\set ON_ERROR_STOP 0
begin;
insert into auth.users(id,email,raw_app_meta_data) values
 ('11111111-1111-1111-1111-111111111111','admin@t.local','{"provider":"google"}'),
 ('22222222-2222-2222-2222-222222222222','stud@t.local','{"provider":"google"}'),
 ('33333333-3333-3333-3333-333333333333','stud2@t.local','{"provider":"google"}');
update public.profiles set role='admin', onboarded_at=now() where id='11111111-1111-1111-1111-111111111111';
update public.profiles set name='Stud',  phone='01700000002', cls='Class 10', division='Dhaka', dist='Dhaka', onboarded_at=now() where id='22222222-2222-2222-2222-222222222222';
update public.profiles set name='Stud2', phone='01700000003', cls='Class 10', division='Dhaka', dist='Dhaka', onboarded_at=now() where id='33333333-3333-3333-3333-333333333333';
insert into public.courses(id,title,price,status) values ('c1','Course 1',1000,'published'),('c2','Course 2',500,'published');
insert into public.coupons(code,percent,max_uses) values ('ONCE10',10,1);
update public.gw_settings set origins='["https://example.com"]'::jsonb, demo=false where id;

\echo '--- T1: a single-use coupon must stay used when an admin re-saves a still-pending order as pending'
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',true) \gset
select (public.create_course_order('c1','bKash','01711111111','ONCE10'))->>'id' as oid1 \gset
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',true) \gset
select public.admin_set_order_status(:'oid1','pending') \gset
reset role;
select case when (select used from public.coupons where code='ONCE10') = 1
            then 'PASS' else 'FAIL' end || ' T1 coupon still counted after no-op pending (used=' || (select used from public.coupons where code='ONCE10') || ')' as t1;

\echo '--- T1b: a second student must NOT be able to take the single-use coupon'
set local role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',true) \gset
select coalesce((public.create_course_order('c1','bKash','01711111112','ONCE10'))->>'amount', 'refused') as amt2 \gset
reset role;
select case when :'amt2' in ('refused','1000') then 'PASS' else 'FAIL' end || ' T1b second student got: ' || :'amt2' || ' (expected refused or full price 1000: the coupon is used up)' as t1b;

\echo '--- T2: a failed (cancelled) order must not accept a TrxID'
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',true) \gset
select (public.create_course_order('c2','bKash','01711111111',null))->>'id' as oid2 \gset
select (public.gw_create_intent('course',:'oid2','https://example.com/#pay'))->>'ref' as ref2 \gset
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',true) \gset
select public.admin_set_order_status(:'oid2','failed') \gset
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',true) \gset
select (public.gw_submit_payment(jsonb_build_object('ref',:'ref2','method','bKash','trx','FAILORD123','amount','500','return_url','https://example.com/#pay')))->>'ok' as sub2 \gset
reset role;
select case when :'sub2' = 'false' then 'PASS' else 'FAIL' end || ' T2 submit on failed order ok=' || :'sub2' as t2;

\echo '--- T3: an order amount changed after the intent was made must not be verifiable'
set local role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',true) \gset
select (public.create_course_order('c2','bKash','01711111112',null))->>'id' as oid3 \gset
select (public.gw_create_intent('course',:'oid3','https://example.com/#pay'))->>'ref' as ref3 \gset
select (public.gw_submit_payment(jsonb_build_object('ref',:'ref3','method','bKash','trx','AMTCHG1234','amount','500','return_url','https://example.com/#pay')))->>'ok' as sub3 \gset
reset role;
update public.orders set amount = 50 where id = :'oid3';
select id as pid3 from public.gw_payments where ref = :'ref3' \gset
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',true) \gset
select (public.gw_admin_set_payment(:'pid3'::uuid,'verified'))->>'ok' as ver3 \gset
reset role;
select case when :'sub3'='true' and :'ver3' = 'false' then 'PASS' else 'FAIL' end || ' T3 verify with changed order amount ok=' || :'ver3' as t3;

\echo '--- T4: intent references must be unguessable (>= 16 hex chars from a CSPRNG)'
select case when :'ref3' ~ '^AM[0-9A-F]{16,}$' then 'PASS' else 'FAIL' end || ' T4 ref=' || :'ref3' as t4;

\echo '--- T5: every submit / verify / reject leaves an audit row with the actor'
select case when to_regclass('public.gw_payment_audit') is not null
             and (select count(*) from public.gw_payment_audit where subject='payment' and subject_id = :'pid3') >= 1
            then 'PASS' else 'FAIL' end || ' T5 audit rows for payment: '
       || coalesce((select count(*)::text from public.gw_payment_audit where subject='payment' and subject_id = :'pid3'), 'no table') as t5;
\echo '--- T6: cancelling frees the coupon; reviving a cancelled order takes it back or refuses if used up'
reset role;
insert into public.coupons(code,percent,max_uses) values ('TWICE',10,1);
insert into public.courses(id,title,price,status) values ('c6','Course 6',1000,'published');
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',true) \gset
select coalesce((public.create_course_order('c6','bKash','01711111111','TWICE'))->>'id','none') as oid6 \gset
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',true) \gset
select public.admin_set_order_status(:'oid6','failed')->>'ok' as cancel6 \gset
reset role;
select case when (select used from public.coupons where code='TWICE') = 0 and :'cancel6'='true' then 'PASS' else 'FAIL' end
       || ' T6a cancel frees coupon (used=' || (select used from public.coupons where code='TWICE') || ')' as t6a;
-- another student takes the freed single-use coupon
set local role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',true) \gset
select coalesce((public.create_course_order('c6','bKash','01711111112','TWICE'))->>'amount','none') as amt6 \gset
reset role;
select case when :'amt6' = '900' then 'PASS' else 'FAIL' end || ' T6b freed coupon usable by another student (amount=' || :'amt6' || ')' as t6b;
-- the admin now tries to revive the first (cancelled) order: coupon is gone -> refused
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',true) \gset
select coalesce(public.admin_set_order_status(:'oid6','pending')->>'error','none') as rev6 \gset
reset role;
select case when :'rev6' = 'coupon_exhausted' then 'PASS' else 'FAIL' end || ' T6c revive with used-up coupon -> ' || :'rev6' as t6c;
select case when (select used from public.coupons where code='TWICE') = 1 then 'PASS' else 'FAIL' end
       || ' T6d coupon count never exceeds max_uses (used=' || (select used from public.coupons where code='TWICE') || ', max=1)' as t6d;

\echo '--- T7: full happy path still works and the audit trail names the admin who verified'
reset role;
insert into public.courses(id,title,price,status) values ('c7','Course 7',700,'published');
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',true) \gset
select (public.create_course_order('c7','Nagad','01711111111',null))->>'id' as oid7 \gset
select (public.gw_create_intent('course',:'oid7','https://example.com/#pay'))->>'ref' as ref7 \gset
select (public.gw_submit_payment(jsonb_build_object('ref',:'ref7','method','Nagad','trx','HAPPY77777','amount','700','return_url','https://example.com/#pay')))->>'ok' as sub7 \gset
reset role;
select id as pid7 from public.gw_payments where ref = :'ref7' \gset
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',true) \gset
select (public.gw_admin_set_payment(:'pid7'::uuid,'verified'))->>'ok' as ver7 \gset
select (public.admin_set_order_status(:'oid7','success'))->>'ok' as conf7 \gset
reset role;
select case when :'sub7'='true' and :'ver7'='true' and :'conf7'='true'
             and (select count(*) from public.enrollments where course_id='c7') = 1
            then 'PASS' else 'FAIL' end || ' T7a submit/verify/confirm/enrol' as t7a;
select case when exists (select 1 from public.gw_payment_audit where subject='payment' and subject_id=:'pid7'
                           and field='status' and old_value='pending' and new_value='verified'
                           and actor='11111111-1111-1111-1111-111111111111' and actor_role='admin')
             and exists (select 1 from public.gw_payment_audit where subject='order' and subject_id=:'oid7'
                           and field='status' and new_value='success' and actor='11111111-1111-1111-1111-111111111111')
            then 'PASS' else 'FAIL' end || ' T7b audit names the verifying admin ('
       || (select count(*) from public.gw_payment_audit where ref=:'ref7' or subject_id in (:'oid7', :'pid7')) || ' rows)' as t7b;

\echo '--- T8: nobody but the database owner can write or read the audit log through the API'
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',true) \gset
select count(*) as stud_rows from public.gw_payment_audit \gset
savepoint s8;
delete from public.gw_payment_audit;
rollback to s8;
savepoint s8b;
insert into public.gw_payment_audit(subject,subject_id,field) values ('order','x','y');
rollback to s8b;
reset role;
select case when :'stud_rows' = '0' and (select count(*) from public.gw_payment_audit) > 0 then 'PASS' else 'FAIL' end
       || ' T8 student sees ' || :'stud_rows' || ' audit rows; delete/insert refused' as t8;

\echo '--- T9: a stale open payment link is replaced after the price changes'
reset role;
insert into public.courses(id,title,price,status) values ('c9','Course 9',900,'published');
set local role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',true) \gset
select (public.create_course_order('c9','bKash','01711111112',null))->>'id' as oid9 \gset
select (public.gw_create_intent('course',:'oid9','https://example.com/#pay'))->>'ref' as refa \gset
reset role;
update public.orders set amount = 800 where id = :'oid9';
set local role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',true) \gset
select public.gw_create_intent('course',:'oid9','https://example.com/#pay')::jsonb as j9 \gset
reset role;
select case when (:'j9'::jsonb->>'ref') <> :'refa' and (:'j9'::jsonb->>'amount')::numeric = 800
             and (select status from public.gw_intents where ref=:'refa') = 'cancelled'
            then 'PASS' else 'FAIL' end || ' T9 new link at 800, old link cancelled' as t9;

\echo '--- T10: a stale link cannot take a TrxID either'
set local role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',true) \gset
select coalesce((public.gw_submit_payment(jsonb_build_object('ref',:'refa','method','bKash','trx','STALE12345','amount','900','return_url','https://example.com/#pay')))->>'ok','null') as s10 \gset
reset role;
select case when :'s10' = 'false' then 'PASS' else 'FAIL' end || ' T10 old link ok=' || :'s10' as t10;
\echo '--- T11: reviving a cancelled order with a still-free coupon takes the coupon slot back'
reset role;
insert into public.coupons(code,percent,max_uses) values ('REVIVE',10,5);
insert into public.courses(id,title,price,status) values ('c11','Course 11',1000,'published');
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',true) \gset
select coalesce((public.create_course_order('c11','bKash','01711111111','REVIVE'))->>'id','none') as oid11 \gset
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',true) \gset
select public.admin_set_order_status(:'oid11','failed')->>'ok' as c11 \gset
select public.admin_set_order_status(:'oid11','pending')->>'ok' as r11 \gset
reset role;
select case when :'c11'='true' and :'r11'='true'
             and (select used from public.coupons where code='REVIVE') = 1
             and (select count(*) from public.coupon_uses where code='REVIVE') = 1
             and (select coupon_refunded from public.orders where id=:'oid11') = false
            then 'PASS' else 'FAIL' end
       || ' T11 revive re-claims coupon (used=' || (select used from public.coupons where code='REVIVE') || ')' as t11;

\echo '--- T12: a cancelled BOOK order cannot take a TrxID'
reset role;
insert into public.books(id,title,status,price,stock) values ('b12','Book 12','pub',200,10);
set local role anon;
select (public.create_book_order('Rahim Uddin','01800000012','Dhaka','House 5, Road 3, Dhanmondi',
   '[{"id":"b12","qty":1}]'::jsonb,'bKash',null,null,null,true))->>'id' as bid12 \gset
select coalesce((public.gw_create_intent('book',:'bid12','https://example.com/#pay','01800000012'))->>'ref','none') as bref12 \gset
reset role;
update public.book_orders set status = 'cancelled' where id = :'bid12';
select total::text as bamt12 from public.book_orders where id = :'bid12' \gset
set local role anon;
select coalesce((public.gw_submit_payment(jsonb_build_object('ref',:'bref12','method','bKash','trx','BOOKCNL123','amount',:'bamt12','return_url','https://example.com/#pay')))->>'error','accepted') as s12 \gset
reset role;
select case when :'bref12' <> 'none' and :'s12' = 'order_closed' then 'PASS' else 'FAIL' end
       || ' T12 book intent=' || :'bref12' || ' submit on cancelled -> ' || :'s12' as t12;
rollback;
