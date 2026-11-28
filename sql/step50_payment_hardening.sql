-- ============================================================
-- Step 50: PAYMENT HARDENING (safe, idempotent; run after step49)
-- ============================================================
-- Closes five real gaps found by attack tests (sql/_tests_step50):
--  1. A single-use coupon was released again whenever an admin re-saved a still-pending order as "pending",
--     so two students could both pay with it. It is now released only when the order is cancelled (failed),
--     and taken back (or refused if used up) when a cancelled order is revived.
--  2. A TrxID could be submitted for an order that had already been cancelled. Now refused ('order_closed'),
--     and cancelling an order cancels its open payment links.
--  3. A payment could be verified after the order amount had changed. Now refused ('order_amount_changed'),
--     and a stale open payment link is replaced by one with the current amount.
--  4. Payment references (AM...) and order ids came from md5(random()), which is not a secret-grade generator.
--     They now come from gen_random_uuid() (CSPRNG); the reference is 16 hex characters instead of 10.
--  5. There was no record of who verified, rejected or changed a payment. public.gw_payment_audit now logs every
--     payment and order status/amount change with the acting user. Only admins can read it; nobody can edit it.
-- Existing ids and references keep working. Nothing here changes what a student sees.
-- ============================================================

-- ---------- 4. CSPRNG helper ----------
create or replace function public.gw_rand_hex(p_len int) returns text
language sql volatile set search_path = public as $$
  select upper(substr(replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''), 1, greatest(least(p_len, 64), 1)))
$$;
revoke all on function public.gw_rand_hex(int) from public, anon, authenticated;

-- ---------- 5. audit log ----------
create table if not exists public.gw_payment_audit (
  id         bigserial primary key,
  at         timestamptz not null default now(),
  subject    text not null check (subject in ('payment','order','book_order')),
  subject_id text not null,
  ref        text,
  field      text not null,
  old_value  text,
  new_value  text,
  actor      uuid,
  actor_role text
);
create index if not exists gw_payment_audit_subject_idx on public.gw_payment_audit (subject, subject_id, at desc);
create index if not exists gw_payment_audit_at_idx on public.gw_payment_audit (at desc);
alter table public.gw_payment_audit enable row level security;
drop policy if exists gw_payment_audit_admin_read on public.gw_payment_audit;
create policy gw_payment_audit_admin_read on public.gw_payment_audit for select using (public.is_admin());
revoke all on public.gw_payment_audit from public, anon, authenticated;
grant select on public.gw_payment_audit to authenticated;

create or replace function public.gw_audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_actor uuid := auth.uid(); v_role text; v_sub text; v_id text; v_ref text; f text; o text; n text;
begin
  select role into v_role from public.profiles where id = v_actor;
  if tg_table_name = 'gw_payments' then
    v_sub := 'payment'; v_id := new.id::text; v_ref := new.ref;
    if tg_op = 'INSERT' then
      insert into public.gw_payment_audit(subject, subject_id, ref, field, old_value, new_value, actor, actor_role)
        values (v_sub, v_id, v_ref, 'submitted', null, new.method || ' ' || new.amount::text || ' trx=' || new.trx, v_actor, v_role);
      return new;
    end if;
    if new.status is distinct from old.status then
      insert into public.gw_payment_audit(subject, subject_id, ref, field, old_value, new_value, actor, actor_role)
        values (v_sub, v_id, v_ref, 'status', old.status, new.status, v_actor, v_role);
    end if;
    return new;
  elsif tg_table_name = 'orders' then
    v_sub := 'order'; v_id := new.id;
    if new.status is distinct from old.status then
      insert into public.gw_payment_audit(subject, subject_id, field, old_value, new_value, actor, actor_role)
        values (v_sub, v_id, 'status', old.status, new.status, v_actor, v_role); end if;
    if new.payment_status is distinct from old.payment_status then
      insert into public.gw_payment_audit(subject, subject_id, field, old_value, new_value, actor, actor_role)
        values (v_sub, v_id, 'payment_status', old.payment_status, new.payment_status, v_actor, v_role); end if;
    if new.amount is distinct from old.amount then
      insert into public.gw_payment_audit(subject, subject_id, field, old_value, new_value, actor, actor_role)
        values (v_sub, v_id, 'amount', old.amount::text, new.amount::text, v_actor, v_role); end if;
    return new;
  else
    v_sub := 'book_order'; v_id := new.id;
    if new.status is distinct from old.status then
      insert into public.gw_payment_audit(subject, subject_id, field, old_value, new_value, actor, actor_role)
        values (v_sub, v_id, 'status', old.status, new.status, v_actor, v_role); end if;
    if new.payment_status is distinct from old.payment_status then
      insert into public.gw_payment_audit(subject, subject_id, field, old_value, new_value, actor, actor_role)
        values (v_sub, v_id, 'payment_status', old.payment_status, new.payment_status, v_actor, v_role); end if;
    if new.total is distinct from old.total then
      insert into public.gw_payment_audit(subject, subject_id, field, old_value, new_value, actor, actor_role)
        values (v_sub, v_id, 'total', old.total::text, new.total::text, v_actor, v_role); end if;
    return new;
  end if;
end $$;
revoke all on function public.gw_audit_row() from public, anon, authenticated;

drop trigger if exists gw_audit_payments_ins on public.gw_payments;
create trigger gw_audit_payments_ins after insert on public.gw_payments
  for each row execute function public.gw_audit_row();
drop trigger if exists gw_audit_payments_upd on public.gw_payments;
create trigger gw_audit_payments_upd after update of status on public.gw_payments
  for each row execute function public.gw_audit_row();
drop trigger if exists gw_audit_orders_upd on public.orders;
create trigger gw_audit_orders_upd after update of status, payment_status, amount on public.orders
  for each row execute function public.gw_audit_row();
drop trigger if exists gw_audit_book_orders_upd on public.book_orders;
create trigger gw_audit_book_orders_upd after update of status, payment_status, total on public.book_orders
  for each row execute function public.gw_audit_row();

-- ---------- 4. ids from a CSPRNG ----------

-- gw_create_intent: strong reference + no re-use of a link whose amount is stale
CREATE OR REPLACE FUNCTION public.gw_create_intent(p_kind text, p_order_id text, p_return_url text, p_phone text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_amount numeric; v_ref text; v_uid uuid := auth.uid(); v_oid text := upper(trim(p_order_id));
        v_ph text := nullif(trim(coalesce(p_phone, '')), '');
begin
  if not public.gw_origin_allowed(p_return_url) then
    return jsonb_build_object('ok', false, 'error', 'bad_return_url'); end if;
  if p_kind = 'course' then
    select amount::numeric into v_amount from public.orders
      where id = v_oid and type = 'course' and status = 'pending'
        and user_id is not distinct from v_uid;
  elsif p_kind = 'book' then
    select bo.total::numeric into v_amount from public.book_orders bo
      where bo.id = v_oid and bo.status = 'pending'
        and (
          (v_ph is not null and bo.phone = v_ph)
          or (v_uid is not null and exists (
                select 1 from public.profiles pr where pr.id = v_uid and pr.phone = bo.phone
             ))
        );
  else
    return jsonb_build_object('ok', false, 'error', 'bad_kind');
  end if;
  if v_amount is null or v_amount <= 0 then
    return jsonb_build_object('ok', false, 'error', 'order_not_found'); end if;
  perform pg_advisory_xact_lock(hashtext(p_kind || ':' || v_oid));
  -- an open link made for an OLD amount (price/coupon changed since) is replaced, never re-used
  update public.gw_intents set status = 'cancelled'
    where order_id = v_oid and status = 'open' and amount <> v_amount;
  if exists (select 1 from public.gw_intents i
             where i.order_id = v_oid and i.status in ('open','pending')
               and i.expires_at > now()) then
    select i.ref, i.amount into v_ref, v_amount from public.gw_intents i
      where i.order_id = v_oid and i.status in ('open','pending')
        and i.expires_at > now() order by i.created_at desc limit 1;
    return jsonb_build_object('ok', true, 'ref', v_ref, 'amount', v_amount, 'existing', true);
  end if;
  v_ref := 'AM' || public.gw_rand_hex(16);
  insert into public.gw_intents (ref, kind, order_id, amount, return_url)
    values (v_ref, p_kind, v_oid, v_amount, p_return_url);
  return jsonb_build_object('ok', true, 'ref', v_ref, 'amount', v_amount);
end $function$;

CREATE OR REPLACE FUNCTION public.create_course_order__core(p_course text, p_method text, p_phone text, p_code text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare uid uuid := auth.uid(); c public.courses; ex public.orders; has_ex boolean; pr public.profiles;
        disc int := 0; v jsonb; cv jsonb := null; oid text; code text := upper(trim(coalesce(p_code, '')));
        free boolean;
begin
  if uid is null then return jsonb_build_object('ok', false, 'msg', 'আগে লগইন করুন'); end if;
  perform pg_advisory_xact_lock(hashtext(uid::text || coalesce(p_course, '')));
  select * into c from public.courses where id = p_course and status = 'published';
  if not found then return jsonb_build_object('ok', false, 'msg', 'কোর্সটি পাওয়া যায়নি'); end if;
  if exists (select 1 from public.enrollments where user_id = uid and course_id = c.id) then
    return jsonb_build_object('ok', false, 'msg', 'এই কোর্সটি আগেই কেনা আছে'); end if;
  select * into ex from public.orders
    where user_id = uid and course_id = c.id and type = 'course' and status = 'pending'
    order by created_at desc limit 1;
  has_ex := found;

  if code <> '' and not (has_ex and ex.coupon_code is not distinct from code) then
    v := public.validate_coupon(code, c.price);
    if coalesce((v->>'ok')::boolean, false) then disc := coalesce((v->>'discount')::int, 0);
    else cv := v; end if;
  end if;
  free := c.price > 0 and disc >= c.price;

  if has_ex and (not free or ex.payment_status <> 'unpaid') then
    return jsonb_build_object('ok', true, 'id', ex.id, 'amount', ex.amount, 'existing', true); end if;

  if free then
    if has_ex then
      update public.orders set status = 'failed' where id = ex.id;
      if ex.coupon_code is not null and not ex.coupon_refunded then
        update public.coupons cp set used = greatest(cp.used - 1, 0) where cp.code = ex.coupon_code;
        delete from public.coupon_uses cu where cu.code = ex.coupon_code and cu.user_id = uid;
        update public.orders set coupon_refunded = true where id = ex.id;
      end if;
    end if;
    select * into pr from public.profiles where id = uid;
    oid := 'TRX' || public.gw_rand_hex(9);
    insert into public.orders(id, user_id, type, item, course_id, amount, method, status, payment_status, paid_at, student_name, phone, coupon_code)
      values (oid, uid, 'course', c.title, c.id, 0, 'Coupon', 'success', 'paid', now(), pr.name,
              case when coalesce(p_phone, '') ~ '^01[3-9][0-9]{8}$' then p_phone else pr.phone end, code);
    perform public.redeem_coupon(code);
    insert into public.enrollments(user_id, course_id, source, granted_by)
      values (uid, c.id, 'payment', null) on conflict (user_id, course_id) do nothing;
    return jsonb_build_object('ok', true, 'id', oid, 'amount', 0, 'free', true, 'course', c.id);
  end if;

  if (select count(*) from public.orders where user_id = uid and status = 'pending') >= 5 then
    return jsonb_build_object('ok', false, 'msg', 'অনেকগুলো অর্ডার অনুমোদনের অপেক্ষায় আছে'); end if;
  if p_method is null or p_method not in ('bKash', 'Nagad', 'Rocket') then
    return jsonb_build_object('ok', false, 'msg', 'পেমেন্ট মাধ্যম সঠিক নয়'); end if;
  if coalesce(p_phone, '') !~ '^01[3-9][0-9]{8}$' then
    return jsonb_build_object('ok', false, 'msg', 'পেমেন্ট নম্বর সঠিক নয়'); end if;
  if cv is not null then return cv; end if;
  select * into pr from public.profiles where id = uid;
  oid := 'TRX' || public.gw_rand_hex(9);
  insert into public.orders(id, user_id, type, item, course_id, amount, method, status, payment_status, student_name, phone, coupon_code)
    values (oid, uid, 'course', c.title, c.id, greatest(c.price - disc, 0), p_method, 'pending', 'unpaid', pr.name, p_phone,
            case when disc > 0 then code else null end);
  if disc > 0 then perform public.redeem_coupon(code); end if;
  return jsonb_build_object('ok', true, 'id', oid, 'amount', greatest(c.price - disc, 0));
end $function$;

CREATE OR REPLACE FUNCTION public.create_book_order(p_name text, p_phone text, p_district text, p_address text, p_items jsonb, p_method text, p_trx text DEFAULT NULL::text, p_sender text DEFAULT NULL::text, p_note text DEFAULT NULL::text, p_pending_payment boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare it jsonb; b public.books; sub int := 0; ship int; oid text; q int; lines jsonb := '[]'::jsonb; reserved int;
        t text := null;
        cfg jsonb; ship_in int; ship_out int;
begin
  if length(trim(coalesce(p_name,''))) < 2 or length(trim(coalesce(p_address,''))) < 8 or length(trim(coalesce(p_district,''))) < 2
    then return jsonb_build_object('ok', false, 'msg', 'নাম, জেলা ও ঠিকানা সঠিক নয়'); end if;
  if coalesce(p_phone,'') !~ '^01[3-9][0-9]{8}$' then return jsonb_build_object('ok', false, 'msg', 'মোবাইল নম্বর সঠিক নয়'); end if;
  if p_method not in ('COD','bKash','Nagad','Rocket','Binance') then return jsonb_build_object('ok', false, 'msg', 'পেমেন্ট মাধ্যম সঠিক নয়'); end if;
  if p_method <> 'COD' and not coalesce(p_pending_payment, false)
    and (coalesce(p_trx,'') !~ '^[A-Za-z0-9]{8,12}$' or coalesce(p_sender,'') !~ '^01[3-9][0-9]{8}$')
    then return jsonb_build_object('ok', false, 'msg', 'TrxID ও পেমেন্ট নম্বর দিন'); end if;

  -- TrxID reuse: only a TrxID that passed the format check above is compared (upper-cased, like the gateway)
  if p_method <> 'COD' and not coalesce(p_pending_payment, false) then
    t := upper(p_trx);
    if exists (select 1 from public.gw_payments g where lower(g.trx) = lower(t) and g.status <> 'rejected')
       or exists (select 1 from public.book_orders bo where upper(bo.trx_id) = t and bo.status <> 'cancelled')
      then return jsonb_build_object('ok', false, 'msg', 'এই TrxID আগে ব্যবহার করা হয়েছে'); end if;
  end if;

  if (select count(*) from public.book_orders where phone = p_phone and status = 'pending') >= 5
    then return jsonb_build_object('ok', false, 'msg', 'অনেকগুলো অর্ডার অপেক্ষায় আছে, আমরা শীঘ্রই কল করব'); end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 10
    then return jsonb_build_object('ok', false, 'msg', 'কার্ট খালি'); end if;

  -- A1: delivery charge from Admin → Website Settings (pub.contact.shipInside / shipOutside).
  -- A missing/invalid key keeps the old behaviour (৳60 inside Dhaka, ৳120 outside).
  select value into cfg from public.site_settings where key = 'pub.contact';
  ship_in  := case when jsonb_typeof(cfg->'shipInside')  = 'number' then greatest((cfg->>'shipInside')::int,  0) else 60  end;
  ship_out := case when jsonb_typeof(cfg->'shipOutside') = 'number' then greatest((cfg->>'shipOutside')::int, 0) else 120 end;

  -- STOCK RACE: lock every book in the cart, always in id order (no deadlock between two carts).
  -- The lock is held to the end of this call, so the next order re-reads reservations AFTER this one is saved.
  perform 1 from public.books
    where status = 'pub' and id in (select e->>'id' from jsonb_array_elements(p_items) e)
    order by id for update;

  for it in select * from jsonb_array_elements(p_items) loop
    q := least(greatest(coalesce((it->>'qty')::int, 0), 0), 10);
    select * into b from public.books where id = it->>'id' and status = 'pub';
    if not found or q < 1 then return jsonb_build_object('ok', false, 'msg', 'একটি বই পাওয়া যায়নি'); end if;
    -- what other PENDING orders already reserved of this book, plus earlier lines of this same cart
    reserved := coalesce((select sum((e->>'qty')::int) from public.book_orders bo,
                            jsonb_array_elements(bo.items) e
                           where bo.status = 'pending' and e->>'id' = b.id), 0)
              + coalesce((select sum((l->>'qty')::int) from jsonb_array_elements(lines) l where l->>'id' = b.id), 0);
    if b.stock - reserved < q then
      return jsonb_build_object('ok', false, 'msg', b.title || ' — স্টকে ' || greatest(b.stock - reserved, 0) || 'টি আছে');
    end if;
    sub := sub + b.price * q;
    lines := lines || jsonb_build_object('id', b.id, 'title', b.title, 'price', b.price, 'qty', q);
  end loop;
  ship := case when trim(p_district) in ('ঢাকা','Dhaka') then ship_in else ship_out end;
  oid := 'BK' || public.gw_rand_hex(8);
  begin
    insert into public.book_orders(id,name,phone,district,address,items,subtotal,shipping,total,method,trx_id,sender,note,payment_status,user_id)
      values (oid, trim(p_name), p_phone, trim(p_district), trim(p_address), lines, sub, ship, sub + ship, p_method,
              coalesce(t, p_trx), p_sender, left(p_note, 300),
              case when p_method <> 'COD' and not coalesce(p_pending_payment, false) then 'submitted' else 'unpaid' end, auth.uid());
  exception when unique_violation then
    -- two requests carried the same TrxID at the same moment; the unique index let only one through
    return jsonb_build_object('ok', false, 'msg', 'এই TrxID আগে ব্যবহার করা হয়েছে');
  end;
  return jsonb_build_object('ok', true, 'id', oid, 'total', sub + ship);
end $function$;

-- ---------- 2 + 3. a TrxID needs a live order with the same amount ----------

CREATE OR REPLACE FUNCTION public.gw_submit_payment(p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare i public.gw_intents; m text := p_payload->>'method'; t text := upper(regexp_replace(coalesce(p_payload->>'trx',''), '\s', '', 'g'));
        a numeric; en boolean; v_ru text; v_ost text; v_oamt numeric;
begin
  select * into i from public.gw_intents
    where ref = upper(trim(coalesce(p_payload->>'ref', '')))
    for update;
  if not found or i.status not in ('open','pending') or i.expires_at <= now() then
    return jsonb_build_object('ok', false, 'error', 'unknown_ref'); end if;
  -- the order behind the link must still be open and still cost what the link says
  if i.kind = 'course' then
    select o.status, o.amount::numeric into v_ost, v_oamt from public.orders o where o.id = i.order_id;
  else
    select b.status, b.total::numeric into v_ost, v_oamt from public.book_orders b where b.id = i.order_id;
  end if;
  if v_ost is distinct from 'pending' then
    return jsonb_build_object('ok', false, 'error', 'order_closed'); end if;
  if v_oamt is distinct from i.amount then
    update public.gw_intents set status = 'cancelled' where ref = i.ref and status = 'open';
    return jsonb_build_object('ok', false, 'error', 'amount_changed'); end if;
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

  if i.kind = 'course' then
    update public.orders
      set payment_status = 'submitted', method = m
      where id = i.order_id and payment_status <> 'paid';
  elsif i.kind = 'book' then
    update public.book_orders
      set payment_status = 'submitted', method = m
      where id = i.order_id and payment_status <> 'paid';
  end if;

  return jsonb_build_object('ok', true);
end $function$;

CREATE OR REPLACE FUNCTION public.gw_admin_set_payment(p_id uuid, p_status text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare p public.gw_payments; i public.gw_intents; ov boolean;
        v_ost text;
        v_oamt numeric;
begin
  if not public.is_admin() then return jsonb_build_object('ok', false, 'error', 'not_admin'); end if;
  if p_status not in ('pending','verified','rejected') then
    return jsonb_build_object('ok', false, 'error', 'bad_status'); end if;

  select * into p from public.gw_payments where id = p_id for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;

  select * into i from public.gw_intents where ref = p.ref for update;
  select exists (select 1 from public.gw_payments v
                  where v.ref = p.ref and v.status = 'verified' and v.id <> p_id) into ov;

  -- Refuse to verify money that no longer matches the order (price or coupon changed after the TrxID was sent)
  if p_status = 'verified' then
    if i.kind = 'course' then
      select o.amount::numeric into v_oamt from public.orders o where o.id = i.order_id;
    else
      select b.total::numeric into v_oamt from public.book_orders b where b.id = i.order_id;
    end if;
    if v_oamt is distinct from p.amount then
      return jsonb_build_object('ok', false, 'error', 'order_amount_changed',
        'msg', 'অর্ডারের পরিমাণ পরিবর্তিত হয়েছে — পেমেন্ট ভেরিফাই করা যাবে না। আগে পরিমাণ মিলিয়ে নিন');
    end if;
  end if;

  -- Refuse to un-verify a payment if the linked order is already confirmed
  if p.status = 'verified' and p_status <> 'verified' and not ov then
    if i.kind = 'course' then
      select status into v_ost from public.orders where id = i.order_id;
      if v_ost in ('success','shipped') then
        return jsonb_build_object('ok', false, 'error', 'order_already_confirmed',
          'msg', 'অর্ডারটি ইতিমধ্যে কনফার্মড — পেমেন্ট বাতিল করতে আগে অর্ডারটি বাতিল/পেন্ডিং করুন');
      end if;
    else
      select status into v_ost from public.book_orders where id = i.order_id;
      if v_ost in ('confirmed','shipped','delivered') then
        return jsonb_build_object('ok', false, 'error', 'order_already_confirmed',
          'msg', 'অর্ডারটি ইতিমধ্যে কনফার্মড — পেমেন্ট বাতিল করতে আগে অর্ডারটি বাতিল/পেন্ডিং করুন');
      end if;
    end if;
  end if;

  -- Idempotent update of payment row
  update public.gw_payments set
    status = p_status,
    verified_at = case when p_status = 'pending' then null else coalesce(verified_at, now()) end,
    verified_by = case when p_status = 'pending' then null else coalesce(verified_by, auth.uid()) end
    where id = p_id;

  -- Update intent & order payment_status ONLY (never order.status or enrollments)
  if p_status = 'verified' then
    update public.gw_intents set status = 'paid' where ref = p.ref;
    if i.kind = 'course' then
      update public.orders
        set payment_status = 'paid',
            paid_at = coalesce(paid_at, now()),
            paid_by = coalesce(paid_by, auth.uid()),
            method = p.method
        where id = i.order_id;
    else
      update public.book_orders
        set payment_status = 'paid',
            paid_at = coalesce(paid_at, now()),
            paid_by = coalesce(paid_by, auth.uid()),
            pay_verified = true,
            method = p.method
        where id = i.order_id;
    end if;
  elsif p_status = 'rejected' then
    if not ov then
      update public.gw_intents set status = 'open' where ref = p.ref and status in ('pending','paid');
      if i.kind = 'course' then
        update public.orders
          set payment_status = 'unpaid', paid_at = null, paid_by = null
          where id = i.order_id;
      else
        update public.book_orders
          set payment_status = 'unpaid', paid_at = null, paid_by = null, pay_verified = false
          where id = i.order_id;
      end if;
    end if;
  else
    if not ov then
      update public.gw_intents set status = 'pending' where ref = p.ref and status in ('open','paid');
      if i.kind = 'course' then
        update public.orders
          set payment_status = 'submitted', paid_at = null, paid_by = null
          where id = i.order_id;
      else
        update public.book_orders
          set payment_status = 'submitted', paid_at = null, paid_by = null, pay_verified = false
          where id = i.order_id;
      end if;
    end if;
  end if;

  return jsonb_build_object('ok', true, 'order_id', i.order_id, 'kind', i.kind);
end $function$;

CREATE OR REPLACE FUNCTION public.admin_set_order_status(p_order text, p_status text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare o public.orders; was_paid boolean; now_paid boolean;
begin
  if not public.is_admin() then
    return jsonb_build_object('ok', false, 'error', 'not_admin', 'msg', 'অনুমতি নেই'); end if;
  if p_status is null or p_status not in ('pending','success','shipped','failed') then
    return jsonb_build_object('ok', false, 'error', 'bad_status', 'msg', 'স্ট্যাটাস সঠিক নয়'); end if;

  select * into o from public.orders where id = p_order for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found', 'msg', 'অর্ডার পাওয়া যায়নি'); end if;
  if p_status = 'shipped' and o.type <> 'book' then
    return jsonb_build_object('ok', false, 'error', 'bad_type', 'msg', '“পাঠানো হয়েছে” শুধু বইয়ের অর্ডারে'); end if;

  was_paid := o.status in ('success','shipped');
  now_paid := p_status in ('success','shipped');

  if now_paid and o.payment_status <> 'paid' then
    return jsonb_build_object('ok', false, 'error', 'payment_not_completed',
      'msg', 'পেমেন্ট সম্পন্ন না হওয়া পর্যন্ত অর্ডার কনফার্ম করা যাবে না');
  end if;

  if now_paid and not was_paid and o.type = 'course' and (o.user_id is null or o.course_id is null) then
    return jsonb_build_object('ok', false, 'error', 'missing_target',
      'msg', 'অর্ডারটি কোনো শিক্ষার্থী/কোর্সের সাথে যুক্ত নয়, ভর্তি দেওয়া যাচ্ছে না'); end if;

  -- reviving a cancelled order takes its coupon slot back, or refuses when the coupon has been used up meanwhile
  if o.coupon_code is not null and o.status = 'failed' and p_status <> 'failed' and o.coupon_refunded then
    update public.coupons set used = used + 1
      where code = o.coupon_code and (max_uses is null or used < max_uses);
    if not found then
      return jsonb_build_object('ok', false, 'error', 'coupon_exhausted',
        'msg', 'কুপনটি আর ব্যবহার করা যাবে না — অর্ডার পুনরায় চালু করা গেল না');
    end if;
    insert into public.coupon_uses(code, user_id) values (o.coupon_code, o.user_id);
    update public.orders set coupon_refunded = false where id = p_order;
  end if;

  update public.orders set status = p_status where id = p_order;

  if now_paid and not was_paid then
    if o.type = 'course' then
      insert into public.enrollments(user_id, course_id, source, granted_by)
        values (o.user_id, o.course_id, 'payment', auth.uid()) on conflict (user_id, course_id) do nothing;
    else
      update public.books set stock = greatest(stock - 1, 0)
        where id = (select b.id from public.books b where b.title = o.item order by b.id limit 1);
    end if;
  elsif was_paid and not now_paid then
    if o.type = 'course' then
      delete from public.enrollments where user_id = o.user_id and course_id = o.course_id and source = 'payment';
    else
      update public.books set stock = stock + 1
        where id = (select b.id from public.books b where b.title = o.item order by b.id limit 1);
    end if;
  end if;

  -- coupon: released ONLY when the order is cancelled (failed). Re-saving a live order as 'pending' keeps it used.
  if o.coupon_code is not null and p_status = 'failed' and not o.coupon_refunded then
    update public.coupons set used = greatest(used - 1, 0) where code = o.coupon_code;
    delete from public.coupon_uses where id = (
      select cu.id from public.coupon_uses cu where cu.code = o.coupon_code and cu.user_id is not distinct from o.user_id
       order by cu.id desc limit 1);
    update public.orders set coupon_refunded = true where id = p_order;
  end if;
  -- cancelling an order closes its open payment links
  if p_status = 'failed' then
    update public.gw_intents set status = 'cancelled' where order_id = p_order and status in ('open','pending');
  end if;

  return jsonb_build_object('ok', true);
end $function$;


-- grants (create or replace keeps them; stated again so a re-run on a fresh role set is explicit)
revoke all on function public.gw_create_intent(text, text, text, text) from public;
grant execute on function public.gw_create_intent(text, text, text, text) to anon, authenticated;
revoke all on function public.gw_submit_payment(jsonb) from public;
grant execute on function public.gw_submit_payment(jsonb) to anon, authenticated;
revoke all on function public.gw_admin_set_payment(uuid, text) from public, anon;
grant execute on function public.gw_admin_set_payment(uuid, text) to authenticated;
revoke all on function public.admin_set_order_status(text, text) from public, anon;
grant execute on function public.admin_set_order_status(text, text) to authenticated;

-- ---------- checks you can run after applying ----------
-- select count(*) from public.gw_payment_audit;                                                   -- grows with every payment action
-- select has_table_privilege('authenticated','public.gw_payment_audit','insert') as can_write;    -- must be false
-- select has_function_privilege('anon','public.gw_rand_hex(int)','execute') as anon_can;          -- must be false
