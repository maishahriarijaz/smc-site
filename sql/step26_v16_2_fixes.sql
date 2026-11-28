-- Step 26 (v16.2): four fixes. Run once after step25 (safe to re-run).
--
--   1) STOCK RACE    — create_book_order locks the book rows (in id order) before it reads the pending
--                      reservations, so simultaneous orders queue up instead of all passing the same stock
--                      check. A book listed twice in one cart is also counted together.
--   2) TRXID REUSE   — the manual path (bKash/Nagad/Rocket with a TrxID typed in the form) rejects a TrxID that
--                      is already on another live book order or a non-rejected gateway payment
--                      (case-insensitive). A partial unique index closes the simultaneous-request race.
--   3) 100%-OFF COUPON — create_course_order: when a coupon covers the whole price (any percent/flat set in
--                      Admin -> Coupons that brings the total to 0) the student is enrolled immediately, in the
--                      same transaction: order saved as success/৳0 with the coupon recorded, coupon used once,
--                      enrollment granted. No gateway, no pending ৳0 order, no burnt coupon without access.
--                      An older pending order of the same course is closed and its coupon given back.
--                      Admin can still mark that order failed: the enrollment is removed and the coupon refunded.
--   4) PHONE LOGIN LOCKOUT — login_email no longer locks a phone number for everybody. Failures are counted per
--                      (phone + caller IP), so an attacker locks only their own address; the victim on another
--                      connection can still sign in. Unknown numbers are counted exactly like real ones (no more
--                      "locked" answer that reveals which numbers are registered). Extra brakes: per-IP across
--                      all numbers, and a high per-phone ceiling against distributed guessing.
--
-- Section 1+2 below. Same signature as step25 (10 arguments), same grants. Only the body changes.

-- ---------- unique TrxID across live book orders (skipped, with a NOTICE, if old data has duplicates) ----------
do $$
begin
  create unique index if not exists book_orders_trx_live_key
    on public.book_orders (upper(trx_id))
    where trx_id is not null and status <> 'cancelled';
exception when unique_violation then
  raise notice 'step26: book_orders already holds duplicate TrxIDs — unique index NOT created. '
               'Find them with: select upper(trx_id), count(*) from public.book_orders '
               'where trx_id is not null and status <> ''cancelled'' group by 1 having count(*) > 1;';
end $$;

drop function if exists public.create_book_order(text, text, text, text, jsonb, text, text, text, text);
drop function if exists public.create_book_order(text, text, text, text, jsonb, text, text, text, text, boolean);
create or replace function public.create_book_order(p_name text, p_phone text, p_district text, p_address text,
  p_items jsonb, p_method text, p_trx text default null, p_sender text default null, p_note text default null,
  p_pending_payment boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare it jsonb; b public.books; sub int := 0; ship int; oid text; q int; lines jsonb := '[]'::jsonb; reserved int;
        t text := null;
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
  ship := case when trim(p_district) in ('ঢাকা','Dhaka') then 60 else 120 end;
  oid := 'BK' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8));
  begin
    insert into public.book_orders(id,name,phone,district,address,items,subtotal,shipping,total,method,trx_id,sender,note)
      values (oid, trim(p_name), p_phone, trim(p_district), trim(p_address), lines, sub, ship, sub + ship, p_method,
              coalesce(t, p_trx), p_sender, left(p_note, 300));
  exception when unique_violation then
    -- two requests carried the same TrxID at the same moment; the unique index let only one through
    return jsonb_build_object('ok', false, 'msg', 'এই TrxID আগে ব্যবহার করা হয়েছে');
  end;
  return jsonb_build_object('ok', true, 'id', oid, 'total', sub + ship);
end $$;
revoke all on function public.create_book_order(text, text, text, text, jsonb, text, text, text, text, boolean) from public, anon;
grant execute on function public.create_book_order(text, text, text, text, jsonb, text, text, text, text, boolean) to anon, authenticated;


-- =====================================================================================================
-- 3) 100%-OFF COUPON: enroll directly when the coupon covers the whole price
-- =====================================================================================================
-- Same signature and grants as step25. The pending-order path for ordinary (part-paid) coupons is unchanged.
create or replace function public.create_course_order(p_course text, p_method text, p_phone text, p_code text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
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

  -- evaluate the coupon now, unless this is the SAME coupon already attached to the pending order
  if code <> '' and not (has_ex and ex.coupon_code is not distinct from code) then
    v := public.validate_coupon(code, c.price);
    if coalesce((v->>'ok')::boolean, false) then disc := coalesce((v->>'discount')::int, 0);
    else cv := v; end if;                                   -- reported below, after the usual checks
  end if;
  free := c.price > 0 and disc >= c.price;                  -- the coupon covers the whole price

  if has_ex and not free then
    return jsonb_build_object('ok', true, 'id', ex.id, 'amount', ex.amount, 'existing', true); end if;

  if free then
    -- an older, still-pending order for this course is closed; its coupon (if any) is given back, once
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
    insert into public.orders(id, user_id, type, item, course_id, amount, method, status, student_name, phone, coupon_code)
      values (oid, uid, 'course', c.title, c.id, 0, 'Coupon', 'success', pr.name,
              case when coalesce(p_phone, '') ~ '^01[3-9][0-9]{8}$' then p_phone else pr.phone end, code);
    perform public.redeem_coupon(code);                      -- raises if the limit ran out meanwhile -> everything rolls back
    insert into public.enrollments(user_id, course_id, source, granted_by)
      values (uid, c.id, 'payment', null) on conflict (user_id, course_id) do nothing;
    return jsonb_build_object('ok', true, 'id', oid, 'amount', 0, 'free', true, 'course', c.id);
  end if;

  -- ordinary paid order (unchanged from step25)
  if (select count(*) from public.orders where user_id = uid and status = 'pending') >= 5 then
    return jsonb_build_object('ok', false, 'msg', 'অনেকগুলো অর্ডার অনুমোদনের অপেক্ষায় আছে'); end if;
  if p_method is null or p_method not in ('bKash', 'Nagad', 'Rocket', 'Card') then
    return jsonb_build_object('ok', false, 'msg', 'পেমেন্ট মাধ্যম সঠিক নয়'); end if;
  if coalesce(p_phone, '') !~ '^01[3-9][0-9]{8}$' then
    return jsonb_build_object('ok', false, 'msg', 'পেমেন্ট নম্বর সঠিক নয়'); end if;
  if cv is not null then return cv; end if;
  select * into pr from public.profiles where id = uid;
  oid := 'TRX' || upper(substr(md5(random()::text || clock_timestamp()::text || uid::text), 1, 9));
  insert into public.orders(id, user_id, type, item, course_id, amount, method, status, student_name, phone, coupon_code)
    values (oid, uid, 'course', c.title, c.id, greatest(c.price - disc, 0), p_method, 'pending', pr.name, p_phone,
            case when disc > 0 then code else null end);
  if disc > 0 then perform public.redeem_coupon(code); end if;
  return jsonb_build_object('ok', true, 'id', oid, 'amount', greatest(c.price - disc, 0));
end $$;
revoke all on function public.create_course_order(text, text, text, text) from public, anon;
grant execute on function public.create_course_order(text, text, text, text) to authenticated;

-- =====================================================================================================
-- 4) PHONE LOGIN: no remote lockout, no "which numbers exist" signal
-- =====================================================================================================
create table if not exists public.login_throttle (
  k text primary key,                                       -- 'p:<phone>|<ip>'  'i:<ip>'  'n:<phone>'
  fails int not null default 0,
  win_start timestamptz not null default now(),
  locked_until timestamptz
);
alter table public.login_throttle enable row level security;   -- no policies on purpose: only login_email touches it
revoke all on public.login_throttle from anon, authenticated;

-- the caller's address as seen by Supabase's edge (Cloudflare header first, else the LAST x-forwarded-for hop,
-- which is the one added by the trusted proxy — the first hop can be written by the caller)
create or replace function public._req_ip() returns text language plpgsql stable as $$
declare h json; x text; parts text[];
begin
  begin h := current_setting('request.headers', true)::json; exception when others then h := null; end;
  x := nullif(trim(coalesce(h->>'cf-connecting-ip', '')), '');
  if x is null then
    parts := string_to_array(coalesce(h->>'x-forwarded-for', ''), ',');
    if array_length(parts, 1) >= 1 then x := nullif(trim(parts[array_length(parts, 1)]), ''); end if;
  end if;
  return left(coalesce(x, 'noip'), 64);
end $$;
revoke all on function public._req_ip() from public, anon, authenticated;

create or replace function public._lt_locked(p_key text) returns boolean language sql stable as $$
  select exists (select 1 from public.login_throttle where k = p_key and locked_until is not null and locked_until > now());
$$;
revoke all on function public._lt_locked(text) from public, anon, authenticated;

create or replace function public._lt_fail(p_key text, p_max int, p_win interval, p_lock interval) returns void
language sql as $$
  insert into public.login_throttle as t (k, fails, win_start) values (p_key, 1, now())
  on conflict (k) do update set
    fails      = case when t.win_start < now() - p_win then 1 else t.fails + 1 end,
    win_start  = case when t.win_start < now() - p_win then now() else t.win_start end,
    locked_until = case when (case when t.win_start < now() - p_win then 1 else t.fails + 1 end) >= p_max
                        then now() + p_lock else t.locked_until end;
$$;
revoke all on function public._lt_fail(text, int, interval, interval) from public, anon, authenticated;

create or replace function public.login_email(p_phone text, p_password text) returns text
language plpgsql security definer set search_path = public, auth, extensions as $$
declare v_email text; v_hash text; ip text := public._req_ip(); kp text; ki text; kn text;
begin
  p_phone := left(coalesce(p_phone, ''), 20);
  kp := 'p:' || p_phone || '|' || ip;  ki := 'i:' || ip;  kn := 'n:' || p_phone;
  -- same answer for real and unknown numbers
  if public._lt_locked(kp) or public._lt_locked(ki) or public._lt_locked(kn) then
    raise exception 'locked' using errcode = 'P0001';
  end if;
  if random() < 0.02 then      -- housekeeping: forget old, unlocked counters
    delete from public.login_throttle where win_start < now() - interval '2 hours'
      and (locked_until is null or locked_until < now());
  end if;

  select u.email, u.encrypted_password into v_email, v_hash
    from public.profiles p join auth.users u on u.id = p.id where p.phone = p_phone;
  if v_hash is null then
    perform crypt(p_password, '$2a$10$abcdefghijklmnopqrstuu');   -- same work for unknown numbers (timing)
  elsif v_hash = crypt(p_password, v_hash) then
    delete from public.login_throttle where k = kp;                -- success clears THIS caller's counter only
    return v_email;
  end if;

  -- wrong password or unknown number: count it the same way
  perform public._lt_fail(kp, 5,  interval '5 minutes',  interval '5 minutes');    -- this phone from this address
  perform public._lt_fail(ki, 20, interval '10 minutes', interval '10 minutes');   -- this address, any number
  perform public._lt_fail(kn, 50, interval '1 hour',     interval '15 minutes');   -- this phone, any address (ceiling)
  return null;
end $$;
revoke all on function public.login_email(text, text) from public;
grant execute on function public.login_email(text, text) to anon, authenticated;
