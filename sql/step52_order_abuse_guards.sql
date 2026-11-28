-- Step 52: abuse guards for the two anonymous book-order RPCs.
--  * create_book_order  -> wrapped: per-IP, per-phone and global rate limits that answer {ok:false,msg}
--                          (a raised exception would show as "internet problem" in the page).
--                          The original function becomes _create_book_order_core (not callable by API roles).
--  * track_book_order   -> failed look-ups are throttled (per IP and per order number); phone spaces ignored.
-- Run after step51. Safe to re-run. Apply to the database BEFORE uploading any new front end.

create table if not exists public.abuse_log (
  id bigint generated always as identity primary key,
  kind text not null, key text not null, at timestamptz not null default now()
);
create index if not exists abuse_log_lookup on public.abuse_log (kind, key, at desc);
alter table public.abuse_log enable row level security;       -- no policy: API roles can never read it
revoke all on public.abuse_log from public, anon, authenticated;

create or replace function public._client_key() returns text
language plpgsql stable security definer set search_path = public as $$
declare h json; ip text;
begin
  begin h := nullif(current_setting('request.headers', true), '')::json; exception when others then h := null; end;
  ip := coalesce(nullif(trim(h->>'cf-connecting-ip'), ''),
                 nullif(trim(split_part(coalesce(h->>'x-forwarded-for', ''), ',', 1)), ''),
                 nullif(trim(h->>'x-real-ip'), ''));
  return coalesce(left(ip, 64), 'noip');
end $$;

-- true = over the limit (the attempt is NOT recorded, so a blocked client is not extended forever)
create or replace function public._abuse_hit(p_kind text, p_key text, p_max int, p_window interval) returns boolean
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if random() < 0.02 then delete from public.abuse_log where at < now() - interval '2 days'; end if;
  select count(*) into n from public.abuse_log where kind = p_kind and key = left(p_key, 80) and at > now() - p_window;
  if n >= p_max then return true; end if;
  insert into public.abuse_log(kind, key) values (p_kind, left(p_key, 80));
  return false;
end $$;
revoke all on function public._client_key() from public, anon, authenticated;
revoke all on function public._abuse_hit(text, text, int, interval) from public, anon, authenticated;

-- move the real order function aside (once) and put the wrapper in its place
do $$
declare f regprocedure := 'public.create_book_order(text,text,text,text,jsonb,text,text,text,text,boolean)'::regprocedure;
begin
  if position('_create_book_order_core' in pg_get_functiondef(f)) = 0 then
    drop function if exists public._create_book_order_core(text,text,text,text,jsonb,text,text,text,text,boolean);
    alter function public.create_book_order(text,text,text,text,jsonb,text,text,text,text,boolean) rename to _create_book_order_core;
  end if;
end $$;
revoke all on function public._create_book_order_core(text,text,text,text,jsonb,text,text,text,text,boolean) from public, anon, authenticated;

create or replace function public.create_book_order(
  p_name text, p_phone text, p_district text, p_address text, p_items jsonb, p_method text,
  p_trx text default null, p_sender text default null, p_note text default null, p_pending_payment boolean default false
) returns jsonb language plpgsql security definer set search_path = public as $$
declare k text := public._client_key();
begin
  if not coalesce(public.is_admin(), false) then
    -- shared mobile IPs are common, so the IP limit is generous; the phone and global limits catch the rest
    if (k <> 'noip' and public._abuse_hit('book_ip', k, 30, interval '1 hour'))
       or public._abuse_hit('book_phone', coalesce(p_phone, ''), 8, interval '1 day')
       or public._abuse_hit('book_all', 'all', 400, interval '10 minutes') then
      return jsonb_build_object('ok', false, 'msg', 'অনেকগুলো অর্ডারের চেষ্টা হয়েছে — কিছুক্ষণ পর আবার চেষ্টা করুন');
    end if;
  end if;
  return public._create_book_order_core(p_name, p_phone, p_district, p_address, p_items, p_method, p_trx, p_sender, p_note, p_pending_payment);
end $$;
grant execute on function public.create_book_order(text,text,text,text,jsonb,text,text,text,text,boolean) to anon, authenticated;

create or replace function public.track_book_order(p_id text, p_phone text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k text := public._client_key(); oid text := upper(trim(coalesce(p_id, '')));
        ph text := regexp_replace(coalesce(p_phone, ''), '\s+', '', 'g'); r jsonb;
begin
  if (k <> 'noip' and (select count(*) from public.abuse_log where kind = 'track_fail' and key = k and at > now() - interval '10 minutes') >= 15)
     or (select count(*) from public.abuse_log where kind = 'track_fail_id' and key = left(oid, 80) and at > now() - interval '10 minutes') >= 8 then
    return jsonb_build_object('ok', false, 'msg', 'অনেকবার চেষ্টা হয়েছে — ১০ মিনিট পর আবার চেষ্টা করুন');
  end if;
  select jsonb_build_object('ok', true, 'id', id, 'status', status, 'total', total, 'subtotal', subtotal,
    'shipping', shipping, 'method', method, 'courier', courier, 'tracking', tracking, 'items', items, 'date', created_at,
    'confirmed_at', confirmed_at, 'shipped_at', shipped_at, 'delivered_at', delivered_at, 'cancelled_at', cancelled_at,
    'district', district) into r from public.book_orders where id = oid and phone = ph;
  if r is null then
    insert into public.abuse_log(kind, key) values ('track_fail', k), ('track_fail_id', left(oid, 80));
    return jsonb_build_object('ok', false, 'msg', 'অর্ডার পাওয়া যায়নি');
  end if;
  return r;
end $$;
grant execute on function public.track_book_order(text, text) to anon, authenticated;
