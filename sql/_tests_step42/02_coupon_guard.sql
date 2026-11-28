begin;
insert into auth.users(id,email,raw_app_meta_data) values ('22222222-2222-2222-2222-222222222222','stud@t.local','{"provider":"google"}');
update public.profiles set name='Stud', phone='01700000002', cls='Class 10', division='Dhaka', dist='Dhaka', onboarded_at=now() where id='22222222-2222-2222-2222-222222222222';
insert into public.courses(id,title,price,status) values ('c2','Course 2',1000,'published');
insert into public.coupons(code,percent) values ('FREE100',100);
update public.gw_settings set origins='["https://example.com"]'::jsonb, demo=false where id;
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',true) \gset
select (public.create_course_order('c2','bKash','01711111111',null))->>'ok' as first_ok;
select id as oid from public.orders limit 1 \gset
select (public.gw_create_intent('course',:'oid','https://example.com/#pay'))->>'ref' as ref \gset
select (public.gw_submit_payment(jsonb_build_object('ref',:'ref','method','bKash','trx','ZZZ111XXX2','amount','1000','return_url','https://example.com/#pay')))->>'ok' as submit_ok;
select public.create_course_order('c2','bKash','01711111111','FREE100')::text as free_attempt;
reset role;
select id=:'oid' as same_order, status, payment_status from public.orders order by created_at;
rollback;
