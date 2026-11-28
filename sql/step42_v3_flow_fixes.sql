-- ============================================================
-- Step 42: fixes for step39-41 (found by replaying steps 1-41 on a scratch Postgres)
-- Idempotent / safe to re-run. Run AFTER step41, BEFORE uploading the new front end.
--  1) CRITICAL: gw_submit_payment was blocked by the payment-protection trigger
--  2) manual-TrxID book orders could never be confirmed (start 'submitted'; p_pay_verified restored)
--  3) a 100% coupon could replace an order whose payment was already submitted/paid
--  4) tab-switch warning no longer auto-submits from a stale draft (client submits real answers)
--  6) book orders get an owner (user_id); dashboard no longer matches signed-in orders by phone alone
--  5) adding an MCQ class crashed (uuid vs 'mcq-..' id) -> mcq_classes->batches trigger removed
-- ============================================================

-- 1) trigger runs as the caller: SECURITY DEFINER RPCs (current_user = owner) pass, direct API writes do not
create or replace function public.protect_order_payment_fields()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user in ('anon','authenticated') and not public.is_admin() then
    if (new.payment_status is distinct from old.payment_status)
       or (new.paid_at is distinct from old.paid_at)
       or (new.paid_by is distinct from old.paid_by) then
      raise exception 'permission_denied: cannot modify payment_status directly';
    end if;
  end if;
  return new;
end $$;

-- 2a) create_book_order: manual TrxID orders start as 'submitted'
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
  oid := 'BK' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8));
  begin
    insert into public.book_orders(id,name,phone,district,address,items,subtotal,shipping,total,method,trx_id,sender,note,payment_status)
      values (oid, trim(p_name), p_phone, trim(p_district), trim(p_address), lines, sub, ship, sub + ship, p_method,
              coalesce(t, p_trx), p_sender, left(p_note, 300),
              case when p_method <> 'COD' and not coalesce(p_pending_payment, false) then 'submitted' else 'unpaid' end);
  exception when unique_violation then
    -- two requests carried the same TrxID at the same moment; the unique index let only one through
    return jsonb_build_object('ok', false, 'msg', 'এই TrxID আগে ব্যবহার করা হয়েছে');
  end;
  return jsonb_build_object('ok', true, 'id', oid, 'total', sub + ship);
end $function$;

-- 2b) admin_update_book_order: p_pay_verified restored
CREATE OR REPLACE FUNCTION public.admin_update_book_order(p_id text, p_status text DEFAULT NULL::text, p_courier text DEFAULT NULL::text, p_tracking text DEFAULT NULL::text, p_note text DEFAULT NULL::text, p_pay_verified boolean DEFAULT NULL::boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare o public.book_orders; it jsonb; b public.books; q int; active boolean; was_active boolean;
begin
  if not public.is_admin() then
    return jsonb_build_object('ok', false, 'error', 'not_admin', 'msg', 'অনুমতি নেই'); end if;
  select * into o from public.book_orders where id = p_id for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found', 'msg', 'অর্ডার পাওয়া যায়নি'); end if;
  if p_status is not null and p_status not in ('pending','confirmed','shipped','delivered','cancelled') then
    return jsonb_build_object('ok', false, 'error', 'bad_status', 'msg', 'স্ট্যাটাস সঠিক নয়'); end if;

  -- p_pay_verified: manual "payment received" switch (needed for manual-TrxID fallback orders)
  if p_pay_verified is true and o.payment_status <> 'paid' then
    update public.book_orders set payment_status = 'paid', pay_verified = true,
      paid_at = coalesce(paid_at, now()), paid_by = coalesce(paid_by, auth.uid()) where id = p_id;
    o.payment_status := 'paid';
  elsif p_pay_verified is false and o.payment_status = 'paid' then
    if o.status in ('confirmed','shipped','delivered') and o.method <> 'COD' then
      return jsonb_build_object('ok', false, 'error', 'order_already_confirmed',
        'msg', 'অর্ডারটি ইতিমধ্যে কনফার্মড — আগে অর্ডারটি পেন্ডিং/বাতিল করুন');
    end if;
    update public.book_orders set pay_verified = false, paid_at = null, paid_by = null,
      payment_status = case when trx_id is not null then 'submitted' else 'unpaid' end where id = p_id;
    o.payment_status := case when o.trx_id is not null then 'submitted' else 'unpaid' end;
  end if;

  -- Non-COD book orders require payment_status = 'paid' before confirmation/shipping
  if p_status is not null and p_status in ('confirmed','shipped','delivered')
     and o.method <> 'COD' and o.payment_status <> 'paid' then
    return jsonb_build_object('ok', false, 'error', 'payment_not_completed',
      'msg', 'পেমেন্ট সম্পন্ন না হওয়া পর্যন্ত অর্ডার কনফার্ম করা যাবে না');
  end if;

  if p_status is not null and p_status <> o.status then
    active := p_status in ('confirmed','shipped','delivered');
    was_active := o.stock_applied;
    if active and not was_active then
      for it in select * from jsonb_array_elements(o.items) loop
        select * into b from public.books where id = it->>'id' for update;
        if found and b.stock < (it->>'qty')::int then
          return jsonb_build_object('ok', false, 'msg', b.title || ' — স্টকে ' || b.stock || 'টি আছে, প্রয়োজন ' || (it->>'qty') || 'টি');
        end if;
      end loop;
      for it in select * from jsonb_array_elements(o.items) loop
        q := (it->>'qty')::int;
        update public.books set stock = greatest(stock - q, 0) where id = it->>'id';
      end loop;
      o.stock_applied := true;
    elsif not active and was_active then
      for it in select * from jsonb_array_elements(o.items) loop
        update public.books set stock = stock + (it->>'qty')::int where id = it->>'id';
      end loop;
      o.stock_applied := false;
    end if;
    update public.book_orders set
      status = p_status, stock_applied = o.stock_applied,
      confirmed_at = case when p_status = 'confirmed' and confirmed_at is null then now() else confirmed_at end,
      shipped_at   = case when p_status = 'shipped'   and shipped_at   is null then now() else shipped_at end,
      delivered_at = case when p_status = 'delivered' then now() else delivered_at end,
      cancelled_at = case when p_status = 'cancelled' then now() else cancelled_at end
      where id = p_id;
    if p_status = 'delivered' and o.method = 'COD' then
      update public.book_orders
        set pay_verified = true, payment_status = 'paid',
            paid_at = coalesce(paid_at, now()), paid_by = coalesce(paid_by, auth.uid())
        where id = p_id;
    end if;
  end if;

  update public.book_orders set
    courier = case when p_courier is null then courier else nullif(trim(p_courier), '') end,
    tracking = case when p_tracking is null then tracking else nullif(trim(p_tracking), '') end,
    admin_note = case when p_note is null then admin_note else nullif(left(p_note, 500), '') end,
    updated_at = now()
    where id = p_id;
  return jsonb_build_object('ok', true);
end $function$;

-- 3) create_course_order__core: never replace an order whose payment is submitted/paid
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
    oid := 'TRX' || upper(substr(md5(random()::text || clock_timestamp()::text || uid::text), 1, 9));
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
  oid := 'TRX' || upper(substr(md5(random()::text || clock_timestamp()::text || uid::text), 1, 9));
  insert into public.orders(id, user_id, type, item, course_id, amount, method, status, payment_status, student_name, phone, coupon_code)
    values (oid, uid, 'course', c.title, c.id, greatest(c.price - disc, 0), p_method, 'pending', 'unpaid', pr.name, p_phone,
            case when disc > 0 then code else null end);
  if disc > 0 then perform public.redeem_coupon(code); end if;
  return jsonb_build_object('ok', true, 'id', oid, 'amount', greatest(c.price - disc, 0));
end $function$;

-- 4) log_exam_warning: log + flag only (client submits the real answers; stale-draft grading lost answers)
create or replace function public.log_exam_warning(p_attempt uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare w int;
begin
  update mcq_attempts set warns = warns + 1, flagged = (warns + 1 >= 3)
    where id = p_attempt and user_id = auth.uid() and submitted_at is null returning warns into w;
  if w is null then return jsonb_build_object('ok', false); end if;
  return jsonb_build_object('ok', true, 'warns', w);
end $$;
revoke all on function public.log_exam_warning(uuid) from public, anon;
grant execute on function public.log_exam_warning(uuid) to authenticated;

-- 5) classes -> batches auto-sync REMOVED: step41 inserted text ids ('mcq-...') into batches.id (uuid), so adding any
--    MCQ class failed with "invalid input syntax for type uuid"; it would also have published junk public batches.
--    The one-way sync batches -> mcq_classes (step40) is kept.
drop trigger if exists trg_mcq_classes_sync_batch on public.mcq_classes;
drop function if exists public.sync_mcq_class_to_batch();

-- 6) book orders get an owner: a signed-in student's order is matched by user_id, not by a phone number anyone can type
alter table public.book_orders add column if not exists user_id uuid;
create index if not exists book_orders_user_idx on public.book_orders (user_id) where user_id is not null;
-- (guest / pre-step42 orders have user_id null and are still matched by phone, as before)

-- 6b) create_book_order stores the owner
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
  oid := 'BK' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8));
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

-- 6c) get_my_dashboard: book orders by owner (or legacy guest orders by phone)
CREATE OR REPLACE FUNCTION public.get_my_dashboard()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
with me as (select * from public.profiles where id = auth.uid()),
own as (select c.* from public.enrollments e join public.courses c on c.id = e.course_id
        where e.user_id = auth.uid() and c.status = 'published')
select jsonb_build_object(
  'profile', (select jsonb_build_object('id', id, 'name', name, 'phone', phone, 'email', email, 'cls', cls,
                'school', school, 'division', division, 'dist', dist, 'streak', streak, 'notif', notif,
                'role', role, 'created_at', created_at) from me),
  'courses', coalesce((select jsonb_agg(jsonb_build_object(
      'id', o.id, 'title', o.title, 'short_title', coalesce(o.short_title, o.title), 'theme', o.theme,
      'thumbnail', o.thumbnail, 'batch', (select name from public.batches where id = o.batch_id),
      'total', (select count(*) from public.lectures l join public.chapters ch on ch.id = l.chapter_id
                join public.subjects s on s.id = ch.subject_id where s.course_id = o.id and l.status = 'published'),
      'done',  (select count(*) from public.lecture_progress lp join public.lectures l on l.id = lp.lecture_id
                join public.chapters ch on ch.id = l.chapter_id join public.subjects s on s.id = ch.subject_id
                where s.course_id = o.id and lp.user_id = auth.uid() and lp.done and l.status = 'published'),
      'mentors', (select coalesce(jsonb_agg(t.name order by t.sort, t.name), '[]'::jsonb)
                  from public.course_teachers ct join public.teachers t on t.id = ct.teacher_id
                  where ct.course_id = o.id and t.active),
      'my_review', (select jsonb_build_object('rating', r.rating, 'body', r.body, 'status', r.status)
                    from public.reviews r where r.course_id = o.id and r.user_id = auth.uid())
    ) order by o.sort) from own o), '[]'::jsonb),
  'routine', coalesce((select jsonb_agg(jsonb_build_object('day', r.day_idx, 'time', r.time_label,
      'subject', r.subject, 'kind', r.kind, 'teacher', r.teacher, 'live_url', r.live_url, 'course_id', r.course_id)
      order by r.day_idx, r.sort)
    from public.routine_items r where r.course_id is null or r.course_id in (select id from own)), '[]'::jsonb),
  'banners', coalesce((select jsonb_agg(jsonb_build_object('title', b.title, 'body', b.body,
      'link_label', b.link_label, 'link_url', b.link_url) order by b.sort, b.created_at)
    from public.dashboard_banners b
    where b.active and (b.batch_id is null or b.batch_id = any (public.my_batch_ids()))), '[]'::jsonb),
  'announcements', coalesce((select jsonb_agg(x) from (
      select jsonb_build_object('id', a.id, 'text', a.text, 'course_id', a.course_id, 'pinned', a.pinned,
             'created_at', a.publish_at) as x
      from public.announcements a
      where a.publish_at <= now()
        and ((a.course_id is null and a.batch_id is null)
         or (a.course_id is not null and a.course_id in (select id from own))
         or (a.batch_id is not null and a.batch_id = any (public.my_batch_ids())))
      order by a.pinned desc, a.publish_at desc limit 30) s), '[]'::jsonb),
  'exams', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'title', e.title, 'kind', e.kind,
      'course_id', e.course_id, 'questions', e.questions, 'mins', e.mins, 'marks', e.marks, 'exam_url', e.exam_url)
      order by e.title)
    from public.exams e where e.status = 'live'
      and (e.kind = 'public' or e.course_id in (select id from own))), '[]'::jsonb),
  'results', coalesce((select jsonb_agg(jsonb_build_object('title', x.title, 'score', x.score, 'total', x.total,
      'taken_at', x.taken_at) order by x.taken_at desc)
    from (select * from public.exam_results where user_id = auth.uid() order by taken_at desc limit 50) x), '[]'::jsonb),
  'orders', coalesce((
    select jsonb_agg(row_obj order by created_at desc) from (
      select o.created_at, jsonb_build_object('id', o.id, 'type', o.type, 'item', o.item,
        'amount', o.amount, 'method', o.method, 'status', o.status, 'payment_status', o.payment_status,
        'created_at', o.created_at) as row_obj
      from public.orders o where o.user_id = auth.uid()
      union all
      select bo.created_at, jsonb_build_object('id', bo.id, 'type', 'book',
        'item', 'বই অর্ডার (' || coalesce(jsonb_array_length(bo.items), 0)::text || 'টি)',
        'amount', bo.total, 'method', bo.method,
        'status', case when bo.status in ('confirmed','shipped','delivered') then 'success'
                       when bo.status = 'cancelled' then 'failed' else 'pending' end,
        'payment_status', bo.payment_status,
        'created_at', bo.created_at) as row_obj
      from public.book_orders bo
      where nullif(btrim(coalesce((select phone from me), '')), '') is not null
        and (bo.user_id = auth.uid() or (bo.user_id is null and bo.phone = (select phone from me)))
    ) combined
  ), '[]'::jsonb)
)
where auth.uid() is not null;
$function$;
