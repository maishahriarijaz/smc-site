-- Step 23: CRITICAL security & race fixes for the payment gateway (PAY-01, PAY-02, PAY-03, PAY-04).
-- Run ONCE after step21 and step22 (safe to re-run: every statement is idempotent).
--
--  PAY-01  gw_submit_payment checked "is there a pending payment?" and then INSERTed without a lock,
--          so two simultaneous submissions could both pass the check (double rows / double approval).
--          Fix: SELECT ... FOR UPDATE on the intent row + a partial UNIQUE index
--               (at most ONE pending payment per ref) enforced by the database itself.
--  PAY-02  gw_admin_set_payment(rejected) re-opened a PAID link (status 'paid' -> 'open') when an
--          OLD payment was rejected after a NEWER one had already been verified -> the customer could
--          submit again on an already-verified order. Fix: the link is freed only when NO other
--          verified payment exists for the same ref; the order revert is guarded the same way.
--  PAY-03  The old throttle was GLOBAL (12 inserts/min across the whole gw_payments table) - on a
--          500-DAU evening peak this blocked legitimate customers, and one attacker could DoS every
--          payment by sending 12 junk submissions. Fix: tiered limits -
--            per-ref   : max 3 submissions / 5 minutes  (per payment link)
--            per-user  : max 5 submissions / 10 minutes (logged-in users; new submitted_by column)
--            global    : max 60 inserts / minute (backstop only)
--          Error codes match the #pay page texts: 'too_many_pending' / 'too_many_attempts' /
--          'rate_limited'.
--  PAY-04  gw_origin_allowed accepted a return_url whose origin EQUALLED THE REQUEST'S OWN Origin
--          header - so a phishing site calling the RPC from its own domain always passed.
--          Fix: the request-origin clause is REMOVED. Only origins explicitly listed in
--               gw_settings.origins are allowed (https only).
--
--  *** REQUIRED ONE-TIME CONFIGURATION (do this or payments will fail with bad_return_url) ***
--  The site's own origin must now be in gw_settings.origins. In the Supabase SQL editor run e.g.:
--      update public.gw_settings
--         set origins = '["https://yourdomain.com","https://www.yourdomain.com"]'::jsonb
--       where id;
--  (also editable from Admin > Website Settings > "পেমেন্ট গেটওয়ে নম্বর" > অতিরিক্ত রিটার্ন অরিজিন)
--  As a migration convenience, if the list is empty this step seeds it with the origins of intents
--  that already have a VERIFIED payment (those were confirmed by the admin, so they are the real store).

-- ---------- 0) seed the origin allow-list from admin-verified intents (only when empty) ----------
do $$
declare seeded text[];
begin
  if coalesce((select origins from public.gw_settings where id), '[]'::jsonb) = '[]'::jsonb then
    select coalesce(array_agg(distinct public.gw_origin_of(i.return_url)), '{}')
      into seeded
      from public.gw_intents i
     where exists (select 1 from public.gw_payments v
                    where v.ref = i.ref and v.status = 'verified')
       and public.gw_origin_of(i.return_url) like 'https://%';
    if seeded is not null and array_length(seeded, 1) > 0 then
      update public.gw_settings set origins = to_jsonb(seeded) where id;
      raise notice 'gw_settings.origins seeded from verified payments: %', array_to_string(seeded, ', ');
      raise notice 'REVIEW IT: admin > Website Settings > extra return origins (remove anything unknown).';
    else
      raise notice 'gw_settings.origins is EMPTY - add your site origin or payments fail with bad_return_url.';
    end if;
  end if;
end $$;

-- ---------- 1) PAY-01: at most ONE pending payment per payment link ----------
-- clean any historical duplicates first (keep the oldest of each ref)
delete from public.gw_payments p
 where p.status = 'pending'
   and exists (select 1 from public.gw_payments q
                where q.ref = p.ref and q.status = 'pending'
                  and (q.created_at < p.created_at or (q.created_at = p.created_at and q.id < p.id)));
create unique index if not exists gw_payments_ref_pending
  on public.gw_payments (ref) where status = 'pending';

-- extra column for the per-user limit (PAY-03); safe on existing installs
alter table public.gw_payments add column if not exists submitted_by uuid
  references public.profiles (id) on delete set null;

-- ---------- 2) PAY-04: origin allow-list only (no more "request origin = allowed") ----------
create or replace function public.gw_origin_allowed(p_url text) returns boolean
language sql stable security definer set search_path = public as $$
  select lower(trim(coalesce(p_url, ''))) like 'https://%'
     and public.gw_origin_of(p_url) <> ''
     and exists (select 1 from public.gw_settings s
                 where s.id and public.gw_origin_of(p_url) = any (
                   select public.gw_origin_of(x) from jsonb_array_elements_text(s.origins) x));
$$;

-- ---------- 3) PAY-01 + PAY-03: rewrite gw_submit_payment (locked + tiered limits) ----------
create or replace function public.gw_submit_payment(p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare i public.gw_intents; m text := p_payload->>'method'; t text := upper(regexp_replace(coalesce(p_payload->>'trx',''), '\s', '', 'g'));
        a numeric; en boolean; v_ru text;
begin
  -- lock the intent row so two simultaneous submissions cannot both pass the checks;
  -- the second one waits here, then re-reads the committed state below.
  select * into i from public.gw_intents
    where ref = upper(trim(coalesce(p_payload->>'ref', '')))
    for update;
  if not found or i.status not in ('open','pending') or i.expires_at <= now() then
    return jsonb_build_object('ok', false, 'error', 'unknown_ref'); end if;
  -- re-check under the lock (the pending row, if any, is now visible)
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
  -- the return url must be on the allow-list, or be the very url the intent was
  -- created with (that url was already validated when the link was created)
  v_ru := coalesce(p_payload->>'return_url', i.return_url);
  if not ( public.gw_origin_allowed(v_ru)
           or public.gw_origin_of(v_ru) = public.gw_origin_of(i.return_url) ) then
    return jsonb_build_object('ok', false, 'error', 'bad_return_url'); end if;
  -- tiered rate limits (per link -> per user -> global backstop)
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
    -- gw_payments_trx_key (trx used elsewhere) or gw_payments_ref_pending (backstop)
    if exists (select 1 from public.gw_payments x
                where lower(x.trx) = lower(t) and x.status <> 'rejected') then
      return jsonb_build_object('ok', false, 'error', 'trx_used');
    end if;
    return jsonb_build_object('ok', false, 'error', 'already_submitted');
  end;
  update public.gw_intents set status = 'pending' where ref = i.ref;
  return jsonb_build_object('ok', true);
end $$;

-- ---------- 4) PAY-02: verify/reject no longer re-opens a link that another VERIFIED payment paid ----------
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
  -- is another payment of the SAME link still verified?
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
  elsif p.status = 'verified' and not ov then
    -- revert the order only when this was the ONLY verified payment of the link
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
    /* PAY-02: free the link only when NO other verified payment exists for it */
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

-- ---------- 5) grants (unchanged recipients; functions were replaced) ----------
grant execute on function public.gw_submit_payment(jsonb) to anon, authenticated;
grant execute on function public.gw_admin_set_payment(uuid, text) to authenticated;
