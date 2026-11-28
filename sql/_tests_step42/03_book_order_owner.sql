begin;
insert into auth.users(id,email,raw_app_meta_data) values
 ('22222222-2222-2222-2222-222222222222','a@t.local','{"provider":"google"}'),
 ('33333333-3333-3333-3333-333333333333','b@t.local','{"provider":"google"}');
update public.profiles set name='Alice', phone='01700000002', cls='Class 10', division='Dhaka', dist='Dhaka', onboarded_at=now() where id='22222222-2222-2222-2222-222222222222';
update public.profiles set name='Mallory', phone='01700000009', cls='Class 10', division='Dhaka', dist='Dhaka', onboarded_at=now() where id='33333333-3333-3333-3333-333333333333';
insert into public.books(id,title,status,price,stock) values ('b1','Book 1','pub',200,10);
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',true) \gset
select (public.create_book_order('Alice Rahman','01700000002','Dhaka','House 5, Road 3, Dhanmondi','[{"id":"b1","qty":1}]'::jsonb,'COD',null,null,null,false))->>'ok' as alice_order;
reset role;
select set_config('request.jwt.claim.sub','',true);
set local role anon;
select (public.create_book_order('Guest Person','01800000005','Dhaka','House 9, Road 1, Gulshan','[{"id":"b1","qty":1}]'::jsonb,'COD',null,null,null,false))->>'ok' as guest_order;
reset role;
select count(*) filter (where user_id is not null) as owned, count(*) filter (where user_id is null) as guest from public.book_orders;
-- Alice gives up her number; Mallory takes it (also takes the guest's number)
update public.profiles set phone='01700000003' where id='22222222-2222-2222-2222-222222222222';
update public.profiles set phone='01800000005' where id='33333333-3333-3333-3333-333333333333';
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',true) \gset
select 'alice (owner) sees her order' as who, jsonb_array_length(coalesce(public.get_my_dashboard()->'orders','[]')) as n;
select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',true) \gset
select 'mallory (took the GUEST phone) sees guest order only' as who, jsonb_array_length(coalesce(public.get_my_dashboard()->'orders','[]')) as n;
reset role;
rollback;
