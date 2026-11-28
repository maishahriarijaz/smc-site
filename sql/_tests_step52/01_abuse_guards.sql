\set ON_ERROR_STOP 0
insert into public.books(id,title,status,price,stock) values ('bk52','Book 52','pub',100,100000);
create or replace function pg_temp.pass(t text, ok boolean) returns void language plpgsql as $$ begin raise notice '% % %', case when ok then 'PASS' else 'FAIL' end, '', t; end $$;
-- A1 order works through the wrapper, with an IP header present
select set_config('request.headers','{"x-forwarded-for":"9.9.9.9, 10.0.0.1"}',false);
select pg_temp.pass('A1 normal guest order still succeeds', (public.create_book_order('Guest One','01711000001','Dhaka','House 1, Road 1, Dhanmondi','[{"id":"bk52","qty":1}]'::jsonb,'COD'))->>'ok' = 'true');
-- A2 the core function is not callable by API roles
set role anon;
do $$ begin perform public._create_book_order_core('x','01711000002','Dhaka','addr addr addr','[{"id":"bk52","qty":1}]'::jsonb,'COD',null,null,null,false); raise notice 'FAIL A2 core callable by anon'; exception when insufficient_privilege then raise notice 'PASS A2 core is not callable by anon'; end $$;
do $$ begin perform public._abuse_hit('x','y',1,interval '1 minute'); raise notice 'FAIL A2b helper callable by anon'; exception when insufficient_privilege then raise notice 'PASS A2b abuse helper is not callable by anon'; end $$;
do $$ begin perform 1 from public.abuse_log; raise notice 'FAIL A2c abuse_log readable by anon'; exception when insufficient_privilege then raise notice 'PASS A2c abuse_log is not readable by anon'; end $$;
reset role;
-- A3 per-IP cap: 30 per hour, the 31st (different phone) answers a normal {ok:false,msg}
do $$ declare i int; r jsonb; last_ok boolean := true; begin
  for i in 2..30 loop r := public.create_book_order('Guest '||i,'0171100'||lpad(i::text,4,'0'),'Dhaka','House 1, Road 1, Dhanmondi','[{"id":"bk52","qty":1}]'::jsonb,'COD'); end loop;
  r := public.create_book_order('Guest 31','01711009999','Dhaka','House 1, Road 1, Dhanmondi','[{"id":"bk52","qty":1}]'::jsonb,'COD');
  raise notice '% A3 31st order from one IP is refused with a message (got: %)', case when r->>'ok'='false' and r->>'msg' like '%অনেকগুলো অর্ডারের চেষ্টা%' then 'PASS' else 'FAIL' end, r->>'msg';
end $$;
-- A4 another IP is unaffected
select set_config('request.headers','{"x-forwarded-for":"8.8.8.8"}',false);
select pg_temp.pass('A4 a different IP can still order', (public.create_book_order('Other IP','01722000001','Dhaka','House 1, Road 1, Dhanmondi','[{"id":"bk52","qty":1}]'::jsonb,'COD'))->>'ok' = 'true');
-- A5 no IP header at all (direct connection): the IP limit is skipped, nobody is locked out
select set_config('request.headers','',false);
do $$ declare i int; r jsonb; bad int := 0; begin for i in 1..35 loop r := public.create_book_order('NoIp '||i,'0173300'||lpad(i::text,4,'0'),'Dhaka','House 1, Road 1, Dhanmondi','[{"id":"bk52","qty":1}]'::jsonb,'COD'); if r->>'ok' <> 'true' then bad := bad+1; end if; end loop;
  raise notice '% A5 no IP header: 35 orders all accepted (refused: %)', case when bad=0 then 'PASS' else 'FAIL' end, bad; end $$;
-- A6 tracking: right answer works, wrong phone fails, 8 failures lock that order number for a while
select set_config('request.headers','{"x-forwarded-for":"7.7.7.7"}',false);
create temp table t52 as select id from public.book_orders where phone='01711000001' limit 1;
select pg_temp.pass('A6 tracking with the right number works (spaces in phone ignored)', (select (public.track_book_order((select id from t52), ' 017 11000001 '))->>'ok' = 'true'));
do $$ declare i int; r jsonb; oid text := (select id from t52); begin
  for i in 1..8 loop perform public.track_book_order(oid,'01800000000'); end loop;
  r := public.track_book_order(oid,'01711000001');
  raise notice '% A7 after 8 wrong tries the order number is locked (got: %)', case when r->>'ok'='false' and r->>'msg' like '%১০ মিনিট%' then 'PASS' else 'FAIL' end, r->>'msg'; end $$;
select pg_temp.pass('A8 unknown order says not found, not an error', (public.track_book_order('BKNOPE000','01711000001'))->>'ok' = 'false');
-- A9 anon can still call both public functions
set role anon;
select pg_temp.pass('A9 anon can call create_book_order and track_book_order', (public.create_book_order('Anon P','01744000001','Dhaka','House 1, Road 1, Dhanmondi','[{"id":"bk52","qty":1}]'::jsonb,'COD'))->>'ok' is not null and (public.track_book_order('BKNOPE000','01711000001'))->>'ok' is not null);
reset role;
