-- Step 37 (v22): PAYMENT GATEWAY FULL REPAIR — one file that brings the whole gateway chain to the
-- correct, tested state on ANY database that ran steps 1..36 (or any partial mix of them).
-- Run ONCE in Supabase → SQL Editor. Safe to re-run at any time.
--
-- WHY THIS FILE EXISTS
--   The gateway symptoms ("does not redirect to the payment gateway", "this payment link is not
--   valid", payments stuck as "waiting for admin approval") come from the DB running an OLDER
--   version of the gateway functions, because:
--     * step23 made gw_origin_allowed() allow-list ONLY — on a fresh install gw_settings.origins
--       is EMPTY, so EVERY checkout failed bad_return_url (the gateway never opened);
--     * step36 fixed that, but if step36 was never run (or an older step file was re-run
--       afterwards, overwriting it) the broken versions come back;
--     * missing EXECUTE grants for anon/authenticated make every RPC 404/42501;
--     * gw_settings.demo = true (fresh installs before step25 PAY-06) makes #pay show the sample
--       payment instead of a real checkout.
--   Re-running OLDER step files (step21/22/23/25) AFTER step37 also re-creates these bugs —
--   the notes at the bottom of this file show the self-check queries to confirm the state.
--
-- WHAT IT FIXES (idempotent: each block is create-or-replace / if-not-exists)
--   1. gw_settings / gw_intents / gw_payments tables + RLS policies (unchanged shapes)
--   2. gw_request_origin / gw_origin_of / gw_origin_allowed  — step36 semantics:
--      host-only compare, lower-case, "www." ignored, https-only, and while the origins list is
--      EMPTY the store the browser is really on is accepted (relaxed mode → strict once set)
--   3. gw_public_config — serves the SAME rule to the #pay page, so page and DB never disagree
--   4. gw_create_intent — step25 PAY-05: owner-only for course orders + advisory lock
--   5. gw_get_intent — already_submitted is reported BEFORE "unknown/invalid", so a TrxID that
--      is waiting for review NEVER shows "link not valid"
--   6. gw_submit_payment — step23 PAY-01/03: row lock, one pending payment per link, trx reuse
--      refused, tiered rate limits, return-url accepts the intent's own address
--   7. gw_admin_set_payment / gw_admin_payments — step25 UI-04/ADM-01: verify approves the order
--      (course enrollment granted), writes the real method, verifier + time shown, rejects free
--      the link again
--   8. EXECUTE grants for anon/authenticated (functions) and table grants (settings editing)
--   9. gw_settings.demo forced to FALSE — a live site must never serve the sample payment
--  10. the constraint guards from step25 (fx 1..1000, origins is a JSON array)

-- ============================================================
-- 1) tables (unchanged shapes; do nothing when they already exist)
-- ============================================================
create table if not exists public.gw_settings (
  id boolean primary key default true check (id),
  numbers jsonb not null default '{}'::jsonb,
  enabled jsonb not null default '{}'::jsonb,
  fx numeric not null default 123,
  demo boolean not null default false,          -- step25 fresh installs are LIVE
  lang text not null default 'bn' check (lang in ('bn','en')),
  shop text not null default 'Shafik Math Care',
  origins jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);
insert into public.gw_settings (id) values (true) on conflict (id) do nothing;
alter table public.gw_settings enable row level security;
drop policy if exists gw_settings_admin on public.gw_settings;
create policy gw_settings_admin on public.gw_settings for all using (public.is_admin()) with check (public.is_admin());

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

create table if not exists public.gw_payments (
  id uuid primary key default gen_random_uuid(),
  ref text not null references public.gw_intents(ref) on delete cascade,
  method text not null check (method in ('bKash','Nagad','Rocket','Binance')),
  trx text not null,
  amount numeric not null check (amount > 0),
  status text not null default 'pending' check (status in ('pending','verified','rejected')),
  created_at timestamptz not null default now(),
  verified_at timestamptz,
  verified_by uuid references public.profiles(id) on delete set null,
  submitted_by uuid references public.profiles(id) on delete set null
);
create index if not exists gw_payments_ref_idx on public.gw_payments (ref);
create unique index if not exists gw_payments_trx_key on public.gw_payments (lower(trx)) where status <> 'rejected';
create unique index if not exists gw_payments_ref_pending on public.gw_payments (ref) where status = 'pending';
alter table public.gw_payments enable row level security;
drop policy if exists gw_payments_admin on public.gw_payments;
create policy gw_payments_admin on public.gw_payments for all using (public.is_admin()) with check (public.is_admin());

-- ============================================================
-- 2) origin check (step36 semantics — THE fix for "link is not valid")
-- ============================================================
create or replace function public.gw_request_origin() returns text
language sql stable as $$
  select coalesce(current_setting('request.headers', true)::jsonb ->> 'origin', '');
$$;

create or replace function public.gw_origin_of(p_url text) returns text
language sql immutable as $$
  select regexp_replace(
           lower(coalesce(nullif(split_part(split_part(split_part(split_part(trim(coalesce(p_url, '')), '//', 2), '/', 1), '?', 1), '#', 1), ''),
                          nullif(split_part(split_part(split_part(trim(coalesce(p_url, '')), '/', 1), '?', 1), '#', 1), ''),
                          '')),
           '^www\.', '');
$$;

create or replace function public.gw_origin_allowed(p_url text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare h text := public.gw_origin_of(p_url); req text := public.gw_request_origin(); s public.gw_settings;
begin
  if lower(trim(coalesce(p_url, ''))) not like 'https://%' or h = '' then return false; end if;
  select * into s from public.gw_settings where id;
  if found and jsonb_typeof(s.origins) = 'array' and jsonb_array_length(s.origins) > 0 then
    -- strict mode: the admin configured the allow-list (compare hosts, www/case/slash tolerant)
    return exists (select 1 from jsonb_array_elements_text(s.origins) x where public.gw_origin_of(x) = h);
  end if;
  -- relaxed mode (fresh install): accept only the store the browser is really on.
  -- v22: the host-vs-host compare is made EXPLICIT here (gw_origin_of applied to the Origin
  -- header) - step36 did this inside the variable, this file does it at the compare so the two
  -- sides can never drift again (step21's original compared the RAW header and never matched).
  return req <> '' and public.gw_origin_of(req) = h;
end $$;

-- ============================================================
-- 3) config for the #pay page (same rule as the server — page and DB agree)
-- ============================================================
create or replace function public.gw_public_config() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s public.gw_settings; req text := public.gw_request_origin(); n jsonb;
begin
  select * into s from public.gw_settings where id;
  if not found then
    insert into public.gw_settings (id) values (true) on conflict do nothing;
    select * into s from public.gw_settings where id;
  end if;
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

-- ============================================================
-- 4) gw_create_intent (step25 PAY-05: owner-only course intents + advisory lock)
-- ============================================================
create or replace function public.gw_create_intent(p_kind text, p_order_id text, p_return_url text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_amount numeric; v_ref text; v_uid uuid := auth.uid(); v_oid text := upper(trim(p_order_id));
begin
  if not public.gw_origin_allowed(p_return_url) then
    return jsonb_build_object('ok', false, 'error', 'bad_return_url'); end if;
  if p_kind = 'course' then
    select amount::numeric into v_amount from public.orders
      where id = v_oid and type = 'course' and status = 'pending'
        and user_id is not distinct from v_uid;   -- owner-only (guest orders: user_id is null)
  elsif p_kind = 'book' then
    select total::numeric into v_amount from public.book_orders
      where id = v_oid and status = 'pending';
  else
    return jsonb_build_object('ok', false, 'error', 'bad_kind');
  end if;
  if v_amount is null or v_amount <= 0 then
    return jsonb_build_object('ok', false, 'error', 'order_not_found'); end if;
  perform pg_advisory_xact_lock(hashtext(p_kind || ':' || v_oid));
  if exists (select 1 from public.gw_intents i
             where i.order_id = v_oid and i.status in ('open','pending')
               and i.expires_at > now()) then
    select i.ref, i.amount into v_ref, v_amount from public.gw_intents i
      where i.order_id = v_oid and i.status in ('open','pending')
        and i.expires_at > now() order by i.created_at desc limit 1;
    return jsonb_build_object('ok', true, 'ref', v_ref, 'amount', v_amount, 'existing', true);
  end if;
  v_ref := 'AM' || upper(substr(md5(random()::text || clock_timestamp()::text || coalesce(v_uid::text, '') || v_oid), 1, 10));
  insert into public.gw_intents (ref, kind, order_id, amount, return_url)
    values (v_ref, p_kind, v_oid, v_amount, p_return_url);
  return jsonb_build_object('ok', true, 'ref', v_ref, 'amount', v_amount);
end $$;

-- ============================================================
-- 5) gw_get_intent (v22: already_submitted wins over every other answer)
-- ============================================================
create or replace function public.gw_get_intent(p_ref text, p_amount text default '')
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare i public.gw_intents; has_pending boolean;
begin
  if coalesce(p_ref, '') !~ '^AM[A-Z0-9]{4,20}$' then
    return jsonb_build_object('ok', false, 'error', 'bad_ref'); end if;
  select * into i from public.gw_intents where ref = upper(trim(p_ref));
  -- v22: a submitted TrxID that is waiting for review must read as done, never as "link not valid"
  if found then
    select exists (select 1 from public.gw_payments p where p.ref = i.ref and p.status = 'pending')
      into has_pending;
    if i.status = 'pending' or has_pending then
      return jsonb_build_object('ok', false, 'error', 'already_submitted'); end if;
  end if;
  if not found then return jsonb_build_object('ok', false, 'error', 'unknown_ref'); end if;
  if i.status = 'cancelled' then return jsonb_build_object('ok', false, 'error', 'cancelled'); end if;
  if i.status = 'paid' then return jsonb_build_object('ok', false, 'error', 'already_paid'); end if;
  if i.expires_at <= now() then return jsonb_build_object('ok', false, 'error', 'expired'); end if;
  if coalesce(trim(p_amount), '') ~ '^[0-9]+(\.[0-9]{1,2})?$'
     and i.amount <> round(trim(p_amount)::numeric, 2) then
    return jsonb_build_object('ok', false, 'error', 'amount_mismatch'); end if;
  return jsonb_build_object('ok', true, 'amount', i.amount, 'kind', i.kind);
end $$;

-- ============================================================
-- 6) gw_submit_payment (step23 PAY-01/03 semantics, unchanged)
-- ============================================================
create or replace function public.gw_submit_payment(p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare i public.gw_intents; m text := p_payload->>'method'; t text := upper(regexp_replace(coalesce(p_payload->>'trx',''), '\s', '', 'g'));
        a numeric; en boolean; v_ru text;
begin
  select * into i from public.gw_intents
    where ref = upper(trim(coalesce(p_payload->>'ref', '')))
    for update;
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
  -- the return url must be allow-listed, or be the very url the intent was created with
  v_ru := coalesce(p_payload->>'return_url', i.return_url);
  if not ( public.gw_origin_allowed(v_ru)
           or public.gw_origin_of(v_ru) = public.gw_origin_of(i.return_url) ) then
    return jsonb_build_object('ok', false, 'error', 'bad_return_url'); end if;
  if (select count(*) from public.gw_payments
       where ref = i.ref and created_at > now() - interval '5 minutes') >= 3 then
    return jsonb_build_object('ok', false, 'error', 'too_many_pending'); end if;
  if auth.uid() is not null and (select count(*) from public.gw_payments
       where submitted_by = auth.uid() and created_at > now() - interval '10 minutes') >= 5 then
    return jsonb_build_object('ok', false, 'error', 'too_many_attempts'); end if;
  if (select count(*) from public.gw_payments
       where created_at > now() - interval '1 minute') >= 60 then
    return jsonb_build_object('ok', false, 'error', 'rate_limited'); end if;
  begin
    insert into public.gw_payments (ref, method, trx, amount, submitted_by)
      values (i.ref, m, t, i.amount, auth.uid());
  exception when unique_violation then
    if exists (select 1 from public.gw_payments x
                where lower(x.trx) = lower(t) and x.status <> 'rejected') then
      return jsonb_build_object('ok', false, 'error', 'trx_used');
    end if;
    return jsonb_build_object('ok', false, 'error', 'already_submitted');
  end;
  update public.gw_intents set status = 'pending' where ref = i.ref;
  return jsonb_build_object('ok', true);
end $$;

-- ============================================================
-- 7) admin verify/reject (step25 UI-04 + PAY-02 semantics)
-- ============================================================
create or replace function public.gw_admin_set_payment(p_id uuid, p_status text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare p public.gw_payments; i public.gw_intents; r jsonb; bs text; cs text; ov boolean;
begin
  if not public.is_admin() then return jsonb_build_object('ok', false, 'error', 'not_admin'); end if;
  if p_status not in ('pending','verified','rejected') then
    return jsonb_build_object('ok', false, 'error', 'bad_status'); end if;
  select * into p from public.gw_payments where id = p_id for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  select * into i from public.gw_intents where ref = p.ref;
  select exists (select 1 from public.gw_payments v
                  where v.ref = p.ref and v.status = 'verified' and v.id <> p_id) into ov;

  -- 1) the order first: if it cannot change, nothing else is touched
  if p_status = 'verified' then
    if i.kind = 'course' then
      r := public.admin_set_order_status(i.order_id, 'success');
    else
      select status into bs from public.book_orders where id = i.order_id;
      r := public.admin_update_book_order(i.order_id, case when bs = 'pending' then 'confirmed' else null end, null, null, null, true);
    end if;
    if not coalesce((r ->> 'ok')::boolean, false) then
      return jsonb_build_object('ok', false, 'error', 'order_failed', 'msg', coalesce(r ->> 'msg', 'অর্ডার অনুমোদন করা যায়নি'));
    end if;
    if i.kind = 'course' then
      update public.orders set method = p.method where id = i.order_id;
    else
      update public.book_orders set method = p.method where id = i.order_id;
    end if;
  elsif p.status = 'verified' and not ov then
    if i.kind = 'course' then
      select status into cs from public.orders where id = i.order_id;
      if cs = 'success' then r := public.admin_set_order_status(i.order_id, 'pending');
      else r := jsonb_build_object('ok', true); end if;
    else
      select status into bs from public.book_orders where id = i.order_id;
      r := public.admin_update_book_order(i.order_id, case when bs = 'confirmed' then 'pending' else null end, null, null, null, false);
    end if;
    if not coalesce((r ->> 'ok')::boolean, false) then
      return jsonb_build_object('ok', false, 'error', 'order_failed', 'msg', coalesce(r ->> 'msg', 'অর্ডার আগের অবস্থায় ফেরানো যায়নি'));
    end if;
  end if;

  -- 2) the payment row
  update public.gw_payments set status = p_status,
    verified_at = case when p_status = 'pending' then null else now() end,
    verified_by = case when p_status = 'pending' then null else auth.uid() end
    where id = p_id;

  -- 3) the payment link
  if p_status = 'verified' then
    update public.gw_intents set status = 'paid' where ref = p.ref;
  elsif p_status = 'rejected' then
    if not ov then
      update public.gw_intents set status = 'open' where ref = p.ref and status in ('pending','paid');
    end if;
  else
    if not ov then
      update public.gw_intents set status = 'pending' where ref = p.ref and status in ('open','paid');
    end if;
  end if;
  return jsonb_build_object('ok', true, 'order_synced', true);
end $$;

create or replace function public.gw_admin_payments(p_limit int default 200, p_status text default null)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('ok', public.is_admin(), 'error', case when public.is_admin() then null else 'not_admin' end,
    'payments', case when public.is_admin() then coalesce((
      select jsonb_agg(jsonb_build_object(
                'id', p.id, 'ref', p.ref, 'kind', i.kind, 'order_id', i.order_id, 'intent_amount', i.amount,
                'method', p.method, 'trx', p.trx, 'amount', p.amount, 'status', p.status,
                'created_at', p.created_at, 'verified_at', p.verified_at,
                'verifier', coalesce(nullif(u.email, ''), v.name))
              order by (p.status <> 'pending') asc, p.created_at desc)
      from (select * from public.gw_payments
             where (coalesce(p_status, '') = '' or status = p_status)
             order by (status <> 'pending') asc, created_at desc
             limit greatest(least(coalesce(p_limit, 200), 500), 1)) p
      join public.gw_intents i on i.ref = p.ref
      left join public.profiles v on v.id = p.verified_by
      left join auth.users u on u.id = p.verified_by), '[]'::jsonb)
    else null end);
$$;

-- ============================================================
-- 8) grants — missing grants are the #1 "the gateway worked in dev but 404s in prod" cause
-- ============================================================
grant usage on schema public to anon, authenticated;
grant execute on function public.gw_public_config() to anon, authenticated;
grant execute on function public.gw_create_intent(text, text, text) to anon, authenticated;
grant execute on function public.gw_get_intent(text, text) to anon, authenticated;
grant execute on function public.gw_submit_payment(jsonb) to anon, authenticated;
grant execute on function public.gw_origin_allowed(text) to anon, authenticated;
grant execute on function public.gw_admin_payments(int, text) to authenticated;
grant execute on function public.gw_admin_set_payment(uuid, text) to authenticated;
grant select, update on public.gw_settings to authenticated;   -- admin panel edits the settings row (RLS: admin only)

-- ============================================================
-- 9) live mode + setting guards (step25 PAY-06 / SEC-05)
-- ============================================================
update public.gw_settings set demo = false where demo = true;   -- live site: no sample payments

update public.gw_settings set fx = 123 where fx < 1 or fx > 1000;
alter table public.gw_settings drop constraint if exists gw_settings_fx_range;
alter table public.gw_settings add constraint gw_settings_fx_range
  check (fx >= 1 and fx <= 1000) not valid;
alter table public.gw_settings validate constraint gw_settings_fx_range;
update public.gw_settings set origins = '[]'::jsonb where jsonb_typeof(origins) <> 'array';
alter table public.gw_settings drop constraint if exists gw_settings_origins_array;
alter table public.gw_settings add constraint gw_settings_origins_array
  check (jsonb_typeof(origins) = 'array') not valid;
alter table public.gw_settings validate constraint gw_settings_origins_array;

-- ============================================================
-- AFTER RUNNING
--   1. Admin → Website Settings → "অতিরিক্ত রিটার্ন অরিজিন": add your real site address,
--      e.g. https://yourdomain.com  (makes the origin check strict; recommended for launch).
--      While the list is EMPTY, checkout still works from the site's own https address.
--   2. Fill the bKash / Nagad / Rocket numbers in the same screen (empty numbers = the method
--      never appears on the gateway page).
--   3. Hard-refresh the site (Ctrl+F5) and confirm the console prints sites_v22-gateway-hardening.
--   4. The site MUST be on https. An http:// site can never pass the gateway checks —
--      the payment page now says so explicitly instead of "link is not valid".
--
-- SELF-CHECK (optional — run by hand in the SQL editor)
--   select demo, origins, numbers, enabled from public.gw_settings;          -- demo must be false
--   select public.gw_origin_of('https://WWW.Example.com/');                  -- example.com
--   select public.gw_origin_allowed('https://yourdomain.com');               -- true once listed
--   select proname, pg_get_function_identity_arguments(oid)
--     from pg_proc where pronamespace = 'public'::regnamespace and proname like 'gw_%';
--   -- the client must call EXACTLY these parameter names:
--   --   gw_create_intent(p_kind, p_order_id, p_return_url) | gw_get_intent(p_ref, p_amount)
--   --   gw_submit_payment(p_payload)                       | gw_public_config()
--
-- WARNING: do NOT re-run step21 / step22 / step23 / step25 after this file — they would
-- re-create the older gateway functions and re-open the bugs fixed here. If that happens,
-- just re-run step37 (it is idempotent).
-- ============================================================
