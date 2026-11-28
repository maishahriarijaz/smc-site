\set ON_ERROR_STOP 0
begin;
insert into auth.users(id,email,raw_app_meta_data) values
 ('11111111-1111-1111-1111-111111111111','admin@t.local','{"provider":"google"}'),
 ('22222222-2222-2222-2222-222222222222','stud@t.local','{"provider":"google"}');
update public.profiles set role='admin', onboarded_at=now() where id='11111111-1111-1111-1111-111111111111';
update public.profiles set name='Stud', phone='01700000002', cls='Class 10', division='Dhaka', dist='Dhaka', onboarded_at=now() where id='22222222-2222-2222-2222-222222222222';
insert into public.courses(id,title,price,status) values ('c1','Course 1',1000,'published');
insert into public.books(id,title,status,price,stock) values ('b1','Book 1','pub',200,10);
update public.gw_settings set origins='["https://example.com"]'::jsonb, demo=false where id;

\echo '=== A. STUDENT: order -> intent -> submit payment'
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',true);
select (public.create_course_order('c1','bKash','01711111111',null))->>'ok' as order_ok;
select id as oid from public.orders limit 1 \gset
select (public.gw_create_intent('course',:'oid','https://example.com/#pay'))->>'ref' as ref \gset
select (public.gw_submit_payment(jsonb_build_object('ref',:'ref','method','bKash','trx','ABC123XYZ9','amount','1000','return_url','https://example.com/#pay')))->>'ok' as submit_ok;
\echo '=== B. STUDENT direct write must still be blocked'
savepoint sp;
update public.orders set payment_status='paid' where id=:'oid';
rollback to sp;
reset role;
select status, payment_status from public.orders;

\echo '=== C. ADMIN: confirm before verify must fail, verify, then confirm'
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',true);
select public.admin_set_order_status(:'oid','success')->>'error' as confirm_before_verify;
select id as pid from public.gw_payments limit 1 \gset
select public.gw_admin_set_payment(:'pid'::uuid,'verified')->>'ok' as verify_ok;
select public.admin_set_order_status(:'oid','success')->>'ok' as confirm_ok;
reset role;
select o.status, o.payment_status, (select count(*) from public.enrollments) as enrolments from public.orders o;

\echo '=== D. BOOK manual-TrxID fallback order'
set local role anon;
select (public.create_book_order('Rahim Uddin','01800000001','Dhaka','House 5, Road 3, Dhanmondi',
   '[{"id":"b1","qty":1}]'::jsonb,'bKash','TRX998877','01800000001',null,false)) as r \gset
select :'r'::jsonb as book_result;
reset role;
select id as bid, status, payment_status from public.book_orders \gset
select :'bid' as bid, :'payment_status' as ps;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',true);
select public.admin_update_book_order(:'bid','confirmed')->>'error' as confirm_unpaid;
select public.admin_update_book_order(:'bid','confirmed',null,null,null,true)->>'ok' as pay_and_confirm;
reset role;
select status, payment_status, pay_verified from public.book_orders;

\echo '=== F. add MCQ class works'
insert into public.mcq_classes(name,sort) values ('Class 99',1);
select count(*) as classes from public.mcq_classes where name='Class 99';
rollback;
