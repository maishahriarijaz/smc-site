-- Step 21: payment gateway (the #pay page inside index.html). Run once after step2 and step14 (safe to re-run).
--   * gw_settings  : payment numbers, enabled methods, USDT rate, test mode — edited live from the admin
--                    "পেমেন্ট গেটওয়ে নম্বর" section (Website Settings page).
--   * gw_intents   : one row per payment link the store opens (course order / book order). The amount is
--                    always read back from here, never from the URL.
--   * gw_payments  : transaction IDs submitted by customers on the #pay page; the admin cross-checks them
--                    in "অর্ডার ও পেমেন্ট" → "গেটওয়ে পেমেন্ট".
--   * create_book_order is replaced with one extra optional parameter (p_pending_payment) so the checkout
--     can place the order first and collect the TrxID on the gateway page right after.

-- ---------- settings (single row, id = true) ----------
create table if not exists public.gw_settings (
  id boolean primary key default true check (id),
  numbers jsonb not null default '{}'::jsonb,   -- {"bkash":"01XXXXXXXXX","nagad":"01XXXXXXXXX","rocket":"01XXXXXXXXX","binance":"123456789"}
  enabled jsonb not null default '{}'::jsonb,   -- {"bKash":true,"Nagad":true,"Rocket":true,"Binance":false}
  fx numeric not null default 123,              -- BDT per 1 USDT (Binance Pay only)
  demo boolean not null default true,           -- test mode: opening #pay without a link shows the sample payment
  lang text not null default 'bn' check (lang in ('bn','en')),
  shop text not null default 'Shafik Math Care',
  origins jsonb not null default '[]'::jsonb,   -- extra allowed return origins; the site's own origin is always allowed
  updated_at timestamptz not null default now()
);
insert into public.gw_settings (id) values (true) on conflict (id) do nothing;
alter table public.gw_settings enable row level security;
drop policy if exists gw_settings_admin on public.gw_settings;
create policy gw_settings_admin on public.gw_settings for all using (public.is_admin()) with check (public.is_admin());

-- ---------- intents (payment links) ----------
create table if not exists public.gw_intents (
  ref text primary key,
  kind text not null check (kind in ('course','book')),
  order_id text not null,
  amount numeric not null check (amount > 0),
  return_url text not null,
  status text not null default 'open' check (status in ('open','pending','paid','cancelled','expired')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours'
);
create index if not exists gw_intents_order_idx on public.gw_intents (order_id);
alter table public.gw_intents enable row level security;
drop policy if exists gw_intents_admin on public.gw_intents;
create policy gw_intents_admin on public.gw_intents for all using (public.is_admin()) with check (public.is_admin());

-- ---------- submitted payments ----------
create table if not exists public.gw_payments (
  id uuid primary key default gen_random_uuid(),
  ref text not null references public.gw_intents(ref) on delete cascade,
  method text not null check (method in ('bKash','Nagad','Rocket','Binance')),
  trx text not null,
  amount numeric not null check (amount > 0),
  status text not null default 'pending' check (status in ('pending','verified','rejected')),
  created_at timestamptz not null default now(),
  verified_at timestamptz,
  verified_by uuid references public.profiles(id) on delete set null
);
create index if not exists gw_payments_ref_idx on public.gw_payments (ref);
create unique index if not exists gw_payments_trx_key on public.gw_payments (lower(trx)) where status <> 'rejected';
alter table public.gw_payments enable row level security;
drop policy if exists gw_payments_admin on public.gw_payments;
create policy gw_payments_admin on public.gw_payments for all using (public.is_admin()) with check (public.is_admin());

-- ---------- helpers ----------
create or replace function public.gw_origin_of(p_url text) returns text
language sql immutable as $$
  select coalesce(nullif(split_part(split_part(trim(coalesce(p_url, '')), '//', 2), '/', 1), ''), '');
$$;

-- request origin (PostgREST forwards browser headers); '' when not available
create or replace function public.gw_request_origin() returns text
language sql stable as $$
  select coalesce(current_setting('request.headers', true)::jsonb ->> 'origin', '');
$$;

create or replace function public.gw_origin_allowed(p_url text) returns boolean
language sql stable security definer set search_path = public as $$
  select lower(trim(coalesce(p_url, ''))) like 'https://%'
     and public.gw_origin_of(p_url) <> ''
     and (  public.gw_origin_of(p_url) = public.gw_request_origin()
         or exists (select 1 from public.gw_settings s
                    where s.id and public.gw_origin_of(p_url) = any (
                      select public.gw_origin_of(x) from jsonb_array_elements_text(s.origins) x)) );
$$;

-- ---------- public config for the #pay page ----------
create or replace function public.gw_public_config() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s public.gw_settings; req text := public.gw_request_origin(); n jsonb;
begin
  select * into s from public.gw_settings where id;
  if not found then
    insert into public.gw_settings (id) values (true) on conflict do nothing;
    select * into s from public.gw_settings where id;
  end if;
  -- the #pay page reads numbers by method name (bKash / Nagad / Rocket / Binance);
  -- they are stored lowercase (bkash / nagad / rocket / binance), so translate here
  n := jsonb_build_object(
    'bKash',   coalesce(s.numbers ->> 'bKash',   s.numbers ->> 'bkash',   ''),
    'Nagad',   coalesce(s.numbers ->> 'Nagad',   s.numbers ->> 'nagad',   ''),
    'Rocket',  coalesce(s.numbers ->> 'Rocket',  s.numbers ->> 'rocket',  ''),
    'Binance', coalesce(s.numbers ->> 'Binance', s.numbers ->> 'binance', ''));
  return jsonb_build_object(
    'ok', true, 'demo', s.demo, 'numbers', n, 'enabled', s.enabled,
    'fx', s.fx, 'lang', s.lang, 'shop', s.shop,
    'origins', case when jsonb_array_length(s.origins) > 0 or coalesce(req, '') = '' then s.origins
                    else s.origins || to_jsonb(req) end);
end $$;

-- ---------- create a payment link for an existing pending order ----------
create or replace function public.gw_create_intent(p_kind text, p_order_id text, p_return_url text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_amount numeric; v_ref text; v_uid uuid := auth.uid();
begin
  if not public.gw_origin_allowed(p_return_url) then
    return jsonb_build_object('ok', false, 'error', 'bad_return_url'); end if;
  if p_kind = 'course' then
    select amount::numeric into v_amount from public.orders
      where id = upper(trim(p_order_id)) and type = 'course' and status = 'pending'
        and (v_uid is null or user_id = v_uid);
  elsif p_kind = 'book' then
    select total::numeric into v_amount from public.book_orders
      where id = upper(trim(p_order_id)) and status = 'pending';
  else
    return jsonb_build_object('ok', false, 'error', 'bad_kind');
  end if;
  if v_amount is null or v_amount <= 0 then
    return jsonb_build_object('ok', false, 'error', 'order_not_found'); end if;
  if exists (select 1 from public.gw_intents i
             where i.order_id = upper(trim(p_order_id)) and i.status in ('open','pending')
               and i.expires_at > now()) then
    select i.ref, i.amount into v_ref, v_amount from public.gw_intents i
      where i.order_id = upper(trim(p_order_id)) and i.status in ('open','pending')
        and i.expires_at > now() order by i.created_at desc limit 1;
    return jsonb_build_object('ok', true, 'ref', v_ref, 'amount', v_amount, 'existing', true);
  end if;
  v_ref := 'AM' || upper(substr(md5(random()::text || clock_timestamp()::text || coalesce(v_uid::text, '') || p_order_id), 1, 10));
  insert into public.gw_intents (ref, kind, order_id, amount, return_url)
    values (v_ref, p_kind, upper(trim(p_order_id)), v_amount, p_return_url);
  return jsonb_build_object('ok', true, 'ref', v_ref, 'amount', v_amount);
end $$;

-- ---------- the #pay page reads the amount here (never from the link) ----------
create or replace function public.gw_get_intent(p_ref text, p_amount text default '')
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare i public.gw_intents; has_pending boolean;
begin
  if coalesce(p_ref, '') !~ '^AM[A-Z0-9]{4,20}$' then
    return jsonb_build_object('ok', false, 'error', 'bad_ref'); end if;
  select * into i from public.gw_intents where ref = upper(trim(p_ref));
  if not found then return jsonb_build_object('ok', false, 'error', 'unknown_ref'); end if;
  if i.status = 'cancelled' then return jsonb_build_object('ok', false, 'error', 'cancelled'); end if;
  if i.status = 'paid' then return jsonb_build_object('ok', false, 'error', 'already_paid'); end if;
  if i.expires_at <= now() then return jsonb_build_object('ok', false, 'error', 'expired'); end if;
  if coalesce(trim(p_amount), '') ~ '^[0-9]+(\.[0-9]{1,2})?$'
     and i.amount <> round(trim(p_amount)::numeric, 2) then
    return jsonb_build_object('ok', false, 'error', 'amount_mismatch'); end if;
  select exists (select 1 from public.gw_payments p where p.ref = i.ref and p.status = 'pending')
    into has_pending;
  if i.status = 'pending' or has_pending then
    return jsonb_build_object('ok', false, 'error', 'already_submitted'); end if;
  return jsonb_build_object('ok', true, 'amount', i.amount, 'kind', i.kind);
end $$;

-- ---------- the #pay page submits the transaction ID here ----------
-- gw_submit_payment(payload jsonb) has ONE named parameter: the body must be {payload: {...}}.
create or replace function public.gw_submit_payment(p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare i public.gw_intents; m text := p_payload->>'method'; t text := upper(regexp_replace(coalesce(p_payload->>'trx',''), '\s', '', 'g'));
        a numeric; en boolean;
begin
  select * into i from public.gw_intents where ref = upper(trim(coalesce(p_payload->>'ref', '')));
  if not found or i.status not in ('open','pending') or i.expires_at <= now() then
    return jsonb_build_object('ok', false, 'error', 'unknown_ref'); end if;
  if exists (select 1 from public.gw_payments p where p.ref = i.ref and p.status = 'pending') then
    return jsonb_build_object('ok', false, 'error', 'already_submitted'); end if;
  select coalesce((s.enabled ->> m)::boolean, true) into en from public.gw_settings s where s.id;
  if m not in ('bKash','Nagad','Rocket','Binance') or not coalesce(en, false) then
    return jsonb_build_object('ok', false, 'error', 'method_disabled'); end if;
  if m = 'Binance' then
    if t !~ '^[0-9]{8,40}$' then return jsonb_build_object('ok', false, 'error', 'bad_trx'); end if;
  elsif t !~ '^[A-Z0-9]{8,12}$' then
    return jsonb_build_object('ok', false, 'error', 'bad_trx'); end if;
  a := case when coalesce(p_payload->>'amount', '') ~ '^[0-9]+(\.[0-9]{1,2})?$'
            then round((p_payload->>'amount')::numeric, 2) else -1 end;
  if a <> i.amount then return jsonb_build_object('ok', false, 'error', 'amount_mismatch'); end if;
  if not public.gw_origin_allowed(coalesce(p_payload->>'return_url', i.return_url)) then
    return jsonb_build_object('ok', false, 'error', 'bad_return_url'); end if;
  if (select count(*) from public.gw_payments where created_at > now() - interval '1 minute') >= 12 then
    return jsonb_build_object('ok', false, 'error', 'rate_limited'); end if;
  begin
    insert into public.gw_payments (ref, method, trx, amount) values (i.ref, m, t, i.amount);
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'error', 'trx_used');
  end;
  update public.gw_intents set status = 'pending' where ref = i.ref;
  return jsonb_build_object('ok', true);
end $$;

-- ---------- admin: list submitted payments (with the linked order) ----------
create or replace function public.gw_admin_payments(p_limit int default 200)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('ok', public.is_admin(), 'error', case when public.is_admin() then null else 'not_admin' end,
    'payments', case when public.is_admin() then coalesce((
      select jsonb_agg(jsonb_build_object(
                'id', p.id, 'ref', p.ref, 'kind', i.kind, 'order_id', i.order_id, 'intent_amount', i.amount,
                'method', p.method, 'trx', p.trx, 'amount', p.amount, 'status', p.status,
                'created_at', p.created_at) order by p.created_at desc)
      from (select * from public.gw_payments order by created_at desc limit greatest(least(coalesce(p_limit, 200), 500), 1)) p
      join public.gw_intents i on i.ref = p.ref), '[]'::jsonb)
    else null end);
$$;

-- ---------- admin: mark a submitted payment verified / rejected ----------
create or replace function public.gw_admin_set_payment(p_id uuid, p_status text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then return jsonb_build_object('ok', false, 'error', 'not_admin'); end if;
  if p_status not in ('pending','verified','rejected') then
    return jsonb_build_object('ok', false, 'error', 'bad_status'); end if;
  update public.gw_payments set status = p_status, verified_at = case when p_status = 'pending' then null else now() end,
    verified_by = case when p_status = 'pending' then null else auth.uid() end
    where id = p_id;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  /* a rejected payment frees the link so the customer can submit a new transaction ID */
  if p_status = 'rejected' then
    update public.gw_intents i set status = 'open' where i.ref = (select p.ref from public.gw_payments p where p.id = p_id)
      and i.status = 'pending';
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- ---------- book orders: allow placing the order before the TrxID exists (gateway collects it next) ----------
-- Same logic as step14; the only change is the extra p_pending_payment parameter:
-- when true, a non-COD order may be placed without a TrxID — the #pay page collects it right after.
drop function if exists public.create_book_order(text, text, text, text, jsonb, text, text, text, text);
create or replace function public.create_book_order(p_name text, p_phone text, p_district text, p_address text,
  p_items jsonb, p_method text, p_trx text default null, p_sender text default null, p_note text default null,
  p_pending_payment boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare it jsonb; b public.books; sub int := 0; ship int; oid text; q int; lines jsonb := '[]'::jsonb;
begin
  if length(trim(coalesce(p_name,''))) < 2 or length(trim(coalesce(p_address,''))) < 8 or length(trim(coalesce(p_district,''))) < 2
    then return jsonb_build_object('ok', false, 'msg', 'নাম, জেলা ও ঠিকানা সঠিক নয়'); end if;
  if coalesce(p_phone,'') !~ '^01[3-9][0-9]{8}$' then return jsonb_build_object('ok', false, 'msg', 'মোবাইল নম্বর সঠিক নয়'); end if;
  if p_method not in ('COD','bKash','Nagad','Rocket') then return jsonb_build_object('ok', false, 'msg', 'পেমেন্ট মাধ্যম সঠিক নয়'); end if;
  if p_method <> 'COD' and not coalesce(p_pending_payment, false)
    and (coalesce(p_trx,'') !~ '^[A-Za-z0-9]{8,12}$' or coalesce(p_sender,'') !~ '^01[3-9][0-9]{8}$')
    then return jsonb_build_object('ok', false, 'msg', 'TrxID ও পেমেন্ট নম্বর দিন'); end if;
  if (select count(*) from public.book_orders where phone = p_phone and status = 'pending') >= 5
    then return jsonb_build_object('ok', false, 'msg', 'অনেকগুলো অর্ডার অপেক্ষায় আছে, আমরা শীঘ্রই কল করব'); end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 10
    then return jsonb_build_object('ok', false, 'msg', 'কার্ট খালি'); end if;
  for it in select * from jsonb_array_elements(p_items) loop
    q := least(greatest(coalesce((it->>'qty')::int, 0), 0), 10);
    select * into b from public.books where id = it->>'id' and status = 'pub';
    if not found or q < 1 then return jsonb_build_object('ok', false, 'msg', 'একটি বই পাওয়া যায়নি'); end if;
    if b.stock < q then return jsonb_build_object('ok', false, 'msg', b.title || ' — স্টকে ' || b.stock || 'টি আছে'); end if;
    sub := sub + b.price * q;
    lines := lines || jsonb_build_object('id', b.id, 'title', b.title, 'price', b.price, 'qty', q);
  end loop;
  ship := case when trim(p_district) in ('ঢাকা','Dhaka') then 60 else 120 end;
  oid := 'BK' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8));
  insert into public.book_orders(id,name,phone,district,address,items,subtotal,shipping,total,method,trx_id,sender,note)
    values (oid, trim(p_name), p_phone, trim(p_district), trim(p_address), lines, sub, ship, sub + ship, p_method, p_trx, p_sender, left(p_note, 300));
  return jsonb_build_object('ok', true, 'id', oid, 'total', sub + ship);
end $$;

grant execute on function public.gw_public_config() to anon, authenticated;
grant execute on function public.gw_create_intent(text, text, text) to anon, authenticated;
grant execute on function public.gw_get_intent(text, text) to anon, authenticated;
grant execute on function public.gw_submit_payment(jsonb) to anon, authenticated;
grant execute on function public.gw_admin_payments(int) to authenticated;
grant execute on function public.gw_admin_set_payment(uuid, text) to authenticated;
grant execute on function public.create_book_order(text,text,text,text,jsonb,text,text,text,text,boolean) to anon, authenticated;
