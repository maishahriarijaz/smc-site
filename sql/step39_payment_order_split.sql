-- ============================================================
-- Step 39: Separate Payment Verification from Order Confirmation
-- Idempotent / safe to re-run.
-- ============================================================

-- 1) Add payment_status, paid_at, paid_by to orders and book_orders
alter table public.orders
  add column if not exists payment_status text not null default 'unpaid',
  add column if not exists paid_at timestamptz,
  add column if not exists paid_by uuid references auth.users(id) on delete set null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'orders_payment_status_check' and conrelid = 'public.orders'::regclass
  ) then
    alter table public.orders
      add constraint orders_payment_status_check
      check (payment_status in ('unpaid','submitted','paid','refunded'));
  end if;
end $$;

alter table public.book_orders
  add column if not exists payment_status text not null default 'unpaid',
  add column if not exists paid_at timestamptz,
  add column if not exists paid_by uuid references auth.users(id) on delete set null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'book_orders_payment_status_check' and conrelid = 'public.book_orders'::regclass
  ) then
    alter table public.book_orders
      add constraint book_orders_payment_status_check
      check (payment_status in ('unpaid','submitted','paid','refunded'));
  end if;
end $$;

-- 2) Backfill existing orders & book_orders (idempotent)
update public.orders o
set payment_status = 'paid',
    paid_at = coalesce(o.paid_at, o.created_at)
where (o.status in ('success','shipped') or (o.amount = 0 and o.method = 'Coupon'))
  and o.payment_status <> 'paid';

update public.orders o
set payment_status = 'submitted'
where o.payment_status = 'unpaid'
  and exists (
    select 1 from public.gw_intents i
    join public.gw_payments p on p.ref = i.ref
    where i.kind = 'course' and i.order_id = o.id and p.status = 'pending'
  );

update public.book_orders b
set payment_status = 'paid',
    paid_at = coalesce(b.paid_at, b.confirmed_at, b.created_at)
where (b.status in ('confirmed','shipped','delivered') or coalesce(b.pay_verified, false) = true)
  and b.payment_status <> 'paid';

update public.book_orders b
set payment_status = 'submitted'
where b.payment_status = 'unpaid'
  and exists (
    select 1 from public.gw_intents i
    join public.gw_payments p on p.ref = i.ref
    where i.kind = 'book' and i.order_id = b.id and p.status = 'pending'
  );

-- 3) Protect payment_status, paid_at, paid_by from direct student writes
revoke insert, update, delete on public.orders from anon, authenticated;
revoke insert, update, delete on public.book_orders from anon, authenticated;

create or replace function public.protect_order_payment_fields()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if (new.payment_status is distinct from old.payment_status)
       or (new.paid_at is distinct from old.paid_at)
       or (new.paid_by is distinct from old.paid_by) then
      raise exception 'permission_denied: cannot modify payment_status directly';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists trg_orders_protect_payment on public.orders;
create trigger trg_orders_protect_payment
  before update on public.orders
  for each row execute function public.protect_order_payment_fields();

drop trigger if exists trg_book_orders_protect_payment on public.book_orders;
create trigger trg_book_orders_protect_payment
  before update on public.book_orders
  for each row execute function public.protect_order_payment_fields();

-- 4) Ensure free 100%-coupon orders set payment_status = 'paid'
create or replace function public.create_course_order__core(
  p_course text, p_method text, p_phone text, p_code text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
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

  if has_ex and not free then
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
end $$;

-- 5) gw_submit_payment: also mark the linked order's payment_status = 'submitted'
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
end $$;

-- 6) gw_admin_set_payment: ONLY updates gw_payments, gw_intents, and order.payment_status.
--    NEVER changes orders.status / book_orders.status or creates enrollments.
create or replace function public.gw_admin_set_payment(p_id uuid, p_status text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare p public.gw_payments; i public.gw_intents; ov boolean;
        v_ost text;
begin
  if not public.is_admin() then return jsonb_build_object('ok', false, 'error', 'not_admin'); end if;
  if p_status not in ('pending','verified','rejected') then
    return jsonb_build_object('ok', false, 'error', 'bad_status'); end if;

  select * into p from public.gw_payments where id = p_id for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;

  select * into i from public.gw_intents where ref = p.ref for update;
  select exists (select 1 from public.gw_payments v
                  where v.ref = p.ref and v.status = 'verified' and v.id <> p_id) into ov;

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
end $$;

-- 7) admin_set_order_status: refuse 'success'/'shipped' unless payment_status = 'paid'
create or replace function public.admin_set_order_status(p_order text, p_status text) returns jsonb
language plpgsql security definer set search_path = public as $$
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

  if o.coupon_code is not null and not o.coupon_refunded and not now_paid then
    update public.coupons set used = greatest(used - 1, 0) where code = o.coupon_code;
    delete from public.coupon_uses where code = o.coupon_code and user_id = o.user_id;
    update public.orders set coupon_refunded = true where id = p_order;
  end if;

  return jsonb_build_object('ok', true);
end $$;

-- 8) admin_update_book_order: refuse 'confirmed'/'shipped'/'delivered' unless payment_status = 'paid'
create or replace function public.admin_update_book_order(
  p_id text, p_status text default null, p_courier text default null, p_tracking text default null,
  p_note text default null, p_pay_verified boolean default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare o public.book_orders; it jsonb; b public.books; q int; active boolean; was_active boolean;
begin
  if not public.is_admin() then
    return jsonb_build_object('ok', false, 'error', 'not_admin', 'msg', 'অনুমতি নেই'); end if;
  select * into o from public.book_orders where id = p_id for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found', 'msg', 'অর্ডার পাওয়া যায়নি'); end if;
  if p_status is not null and p_status not in ('pending','confirmed','shipped','delivered','cancelled') then
    return jsonb_build_object('ok', false, 'error', 'bad_status', 'msg', 'স্ট্যাটাস সঠিক নয়'); end if;

  if p_status is not null and p_status in ('confirmed','shipped','delivered') and o.payment_status <> 'paid' then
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
  end if;

  update public.book_orders set
    courier = case when p_courier is null then courier else nullif(trim(p_courier), '') end,
    tracking = case when p_tracking is null then tracking else nullif(trim(p_tracking), '') end,
    admin_note = case when p_note is null then admin_note else nullif(left(p_note, 500), '') end,
    updated_at = now()
    where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- 9) gw_admin_payments: include order_status and payment_status for the Payments page
create or replace function public.gw_admin_payments(p_limit int default 200, p_status text default null)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('ok', public.is_admin(), 'error', case when public.is_admin() then null else 'not_admin' end,
    'payments', case when public.is_admin() then coalesce((
      select jsonb_agg(jsonb_build_object(
                'id', p.id, 'ref', p.ref, 'kind', i.kind, 'order_id', i.order_id, 'intent_amount', i.amount,
                'method', p.method, 'trx', p.trx, 'amount', p.amount, 'status', p.status,
                'created_at', p.created_at, 'verified_at', p.verified_at,
                'verifier', coalesce(nullif(u.email, ''), v.name),
                'order_status', coalesce(o.status, bo.status),
                'payment_status', coalesce(o.payment_status, bo.payment_status))
              order by (p.status <> 'pending') asc, p.created_at desc)
      from (select * from public.gw_payments
             where (coalesce(p_status, '') = '' or status = p_status)
             order by (status <> 'pending') asc, created_at desc
             limit greatest(least(coalesce(p_limit, 200), 500), 1)) p
      join public.gw_intents i on i.ref = p.ref
      left join public.orders o on i.kind = 'course' and o.id = i.order_id
      left join public.book_orders bo on i.kind = 'book' and bo.id = i.order_id
      left join public.profiles v on v.id = p.verified_by
      left join auth.users u on u.id = p.verified_by), '[]'::jsonb)
    else null end);
$$;

-- 10) get_my_dashboard: expose payment_status on student orders for the 3-step tracker
create or replace function public.get_my_dashboard() returns jsonb
language sql stable security definer set search_path = public as $$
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
  'orders', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'type', o.type, 'item', o.item,
      'amount', o.amount, 'method', o.method, 'status', o.status, 'payment_status', o.payment_status,
      'created_at', o.created_at)
      order by o.created_at desc)
    from public.orders o where o.user_id = auth.uid()), '[]'::jsonb)
)
where auth.uid() is not null;
$$;
