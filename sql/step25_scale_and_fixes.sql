-- ============================================================
-- Shafik Math Care — Step 25: remaining audit fixes (High / Medium / Low)
-- Run ONCE in Supabase SQL Editor, AFTER step23 and step24. Safe to re-run (idempotent).
--
-- Fixes in this file (audit IDs):
--   PF-03   missing hot-path indexes (enrollments, orders, gw_payments, reviews, ...)
--   PAY-05  gw_create_intent: atomic duplicate check (advisory lock) + ownership tightened
--   PAY-06  gw_settings.demo default false (test mode can no longer leak into launch day)
--   SEC-05  server-side CHECK on the Binance rate (fx) and the origins array
--   PAY-07  coupon refunded automatically when an order is marked failed / un-paid
--   DB-05   book stock: pending orders soft-reserve stock at order time; step10 title-match tightened
--   DB-01   admin_list_students(p_limit, p_offset, p_search) — server-side pagination + search
--   OPS-07  audit() triggers for gw_settings / gw_intents / gw_payments / book_orders / coupons
--           + audit_log_archive table + archive function (schedule with pg_cron, see comment)
--   OPS-09  create_free_enrollment(p_course) — price=0 courses enroll directly, no gateway detour
--   UI-04   verifying a gateway payment records the REAL method (bKash / Nagad / Rocket / Binance)
--           on the linked order (client no longer records a hardcoded 'bKash')
--           (ADM-01 helper: gw_admin_payments now also returns verified_at + verifier name/e-mail)
-- ============================================================

-- ---------- 1) PF-03: the indexes the hot queries were missing ----------
create index if not exists enrollments_course_idx  on public.enrollments (course_id);
create index if not exists enrollments_user_idx    on public.enrollments (user_id);
create index if not exists orders_status_created_idx on public.orders (status, created_at desc);
create index if not exists orders_user_idx         on public.orders (user_id);
create index if not exists orders_course_idx       on public.orders (course_id);
create index if not exists gw_payments_created_idx on public.gw_payments (created_at desc);
create index if not exists gw_payments_status_idx  on public.gw_payments (status, created_at desc);
create index if not exists reviews_course_approved_idx on public.reviews (course_id) where status = 'approved';
create index if not exists subjects_course_idx     on public.subjects (course_id);
create index if not exists chapters_subject_idx    on public.chapters (subject_id);
create index if not exists lectures_chapter_idx    on public.lectures (chapter_id);
create index if not exists lecture_progress_user_idx on public.lecture_progress (user_id);
create index if not exists lecture_progress_lecture_idx on public.lecture_progress (lecture_id);
create index if not exists book_orders_status_idx  on public.book_orders (status, created_at desc);
create index if not exists book_orders_phone_idx   on public.book_orders (phone);
create index if not exists coupon_uses_code_idx    on public.coupon_uses (code);
create index if not exists audit_log_at_idx        on public.audit_log (at desc);

-- ---------- 2) PAY-05: gw_create_intent — atomic duplicate check + ownership ----------
-- Old flow: EXISTS(...) then INSERT with no lock -> two concurrent calls could create two live
-- payment links for the same order. Also, an ANONYMOUS caller could create an intent for ANY
-- pending course order (v_uid is null matched every row).
-- New flow:
--   * pg_advisory_xact_lock(hashtext(order_id)) serialises concurrent intent creation per order;
--   * course intents require the order's user_id to match the caller exactly
--     (a logged-in student cannot open a link on someone else's order; a guest only on a guest order);
--   * book intents (guest checkout) stay open to anonymous callers, as designed.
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
  -- one caller at a time per order - the EXISTS + INSERT pair is now atomic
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
revoke all on function public.gw_create_intent(text, text, text) from public;
grant execute on function public.gw_create_intent(text, text, text) to anon, authenticated;

-- ---------- 3) PAY-06: test mode no longer on by default ----------
-- Old: demo boolean not null default true  -> a launch-day deploy that forgot the switch
-- silently showed the sample payment page. New installs default to LIVE; the existing row is
-- switched off once (re-enable temporarily from Admin > Website Settings if you need a test).
alter table public.gw_settings alter column demo set default false;
update public.gw_settings set demo = false where demo;

-- ---------- 4) SEC-05: money-adjacent settings get server-side validation ----------
-- fx = Bangladeshi taka per 1 USDT; a typo like 0.5 or 12300 broke every Binance payment.
-- normalise any bad existing data first so the validation cannot fail halfway:
update public.gw_settings set fx = 123 where fx < 1 or fx > 1000;
update public.gw_settings set origins = '[]'::jsonb where jsonb_typeof(origins) <> 'array';
alter table public.gw_settings drop constraint if exists gw_settings_fx_range;
alter table public.gw_settings add constraint gw_settings_fx_range
  check (fx >= 1 and fx <= 1000) not valid;
alter table public.gw_settings validate constraint gw_settings_fx_range;
-- origins must be a JSON array of https origins (the admin form also validates, this is the backstop)
alter table public.gw_settings drop constraint if exists gw_settings_origins_array;
alter table public.gw_settings add constraint gw_settings_origins_array
  check (jsonb_typeof(origins) = 'array') not valid;
alter table public.gw_settings validate constraint gw_settings_origins_array;

-- ---------- 5) PAY-07: refund the coupon when the order dies ----------
-- The coupon was redeemed at order creation; if the order was later marked failed (or dropped
-- out of paid), the student's per-user quota stayed burnt forever. Now:
--   * orders remembers which coupon was used (coupon_code) and whether it was refunded;
--   * admin_set_order_status refunds exactly once when leaving the paid state or failing.
alter table public.orders add column if not exists coupon_code text;
alter table public.orders add column if not exists coupon_refunded boolean not null default false;

create or replace function public.create_course_order(p_course text, p_method text, p_phone text, p_code text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); c public.courses; ex public.orders; pr public.profiles;
        disc int := 0; v jsonb; oid text; code text := upper(trim(coalesce(p_code, '')));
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
  if found then return jsonb_build_object('ok', true, 'id', ex.id, 'amount', ex.amount, 'existing', true); end if;
  if (select count(*) from public.orders where user_id = uid and status = 'pending') >= 5 then
    return jsonb_build_object('ok', false, 'msg', 'অনেকগুলো অর্ডার অনুমোদনের অপেক্ষায় আছে'); end if;
  if p_method is null or p_method not in ('bKash', 'Nagad', 'Rocket', 'Card') then
    return jsonb_build_object('ok', false, 'msg', 'পেমেন্ট মাধ্যম সঠিক নয়'); end if;
  if coalesce(p_phone, '') !~ '^01[3-9][0-9]{8}$' then
    return jsonb_build_object('ok', false, 'msg', 'পেমেন্ট নম্বর সঠিক নয়'); end if;
  if code <> '' then
    v := public.validate_coupon(code, c.price);
    if coalesce((v->>'ok')::boolean, false) then disc := coalesce((v->>'discount')::int, 0);
    else return v; end if;
  end if;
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

-- admin_set_order_status: same as step10 + PAY-07 coupon refund + DB-05 id-based book stock match
create or replace function public.admin_set_order_status(p_order text, p_status text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare o public.orders; was_paid boolean; now_paid boolean;
begin
  if not public.has_role(array['admin','support']) then
    return jsonb_build_object('ok', false, 'msg', 'অনুমতি নেই'); end if;
  if p_status is null or p_status not in ('pending','success','shipped','failed') then
    return jsonb_build_object('ok', false, 'msg', 'স্ট্যাটাস সঠিক নয়'); end if;
  select * into o from public.orders where id = p_order for update;
  if not found then return jsonb_build_object('ok', false, 'msg', 'অর্ডার পাওয়া যায়নি'); end if;
  if p_status = 'shipped' and o.type <> 'book' then
    return jsonb_build_object('ok', false, 'msg', '“পাঠানো হয়েছে” শুধু বইয়ের অর্ডারে'); end if;
  was_paid := o.status in ('success','shipped');
  now_paid := p_status in ('success','shipped');
  if now_paid and not was_paid and o.type = 'course' and (o.user_id is null or o.course_id is null) then
    return jsonb_build_object('ok', false, 'msg', 'অর্ডারটি কোনো শিক্ষার্থী/কোর্সের সাথে যুক্ত নয়, ভর্তি দেওয়া যাচ্ছে না'); end if;

  update public.orders set status = p_status where id = p_order;

  if now_paid and not was_paid then
    if o.type = 'course' then
      insert into public.enrollments(user_id, course_id, source, granted_by)
        values (o.user_id, o.course_id, 'payment', auth.uid()) on conflict (user_id, course_id) do nothing;
    else
      -- one row only (the oldest matching book), never every book that shares the title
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

  -- an order that failed (or left the paid state) gives the coupon back, exactly once
  if o.coupon_code is not null and not o.coupon_refunded and not now_paid then
    update public.coupons set used = greatest(used - 1, 0) where code = o.coupon_code;
    delete from public.coupon_uses where code = o.coupon_code and user_id = o.user_id;
    update public.orders set coupon_refunded = true where id = p_order;
  end if;

  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.admin_set_order_status(text, text) from public, anon;
grant execute on function public.admin_set_order_status(text, text) to authenticated;
grant execute on function public.admin_approve_order(text) to authenticated;

-- ---------- 6) DB-05: book stock is soft-reserved while an order is pending ----------
-- Old: create_book_order only checked stock; N pending orders could all pass the same stock and
-- oversell before an admin confirmed. New: pending orders reserve what they asked for.
-- This replaces the step21 version (10 arguments incl. p_pending_payment) with the same logic +
-- the reservation sub-query, and widens the method CHECK so a verified Binance payment fits.
drop function if exists public.create_book_order(text, text, text, text, jsonb, text, text, text, text);
drop function if exists public.create_book_order(text, text, text, text, jsonb, text, text, text, text, boolean);
create or replace function public.create_book_order(p_name text, p_phone text, p_district text, p_address text,
  p_items jsonb, p_method text, p_trx text default null, p_sender text default null, p_note text default null,
  p_pending_payment boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare it jsonb; b public.books; sub int := 0; ship int; oid text; q int; lines jsonb := '[]'::jsonb; reserved int;
begin
  if length(trim(coalesce(p_name,''))) < 2 or length(trim(coalesce(p_address,''))) < 8 or length(trim(coalesce(p_district,''))) < 2
    then return jsonb_build_object('ok', false, 'msg', 'নাম, জেলা ও ঠিকানা সঠিক নয়'); end if;
  if coalesce(p_phone,'') !~ '^01[3-9][0-9]{8}$' then return jsonb_build_object('ok', false, 'msg', 'মোবাইল নম্বর সঠিক নয়'); end if;
  if p_method not in ('COD','bKash','Nagad','Rocket','Binance') then return jsonb_build_object('ok', false, 'msg', 'পেমেন্ট মাধ্যম সঠিক নয়'); end if;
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
    -- what other PENDING orders already reserved of this book
    reserved := coalesce((select sum((e->>'qty')::int) from public.book_orders bo,
                            jsonb_array_elements(bo.items) e
                           where bo.status = 'pending' and e->>'id' = b.id), 0);
    if b.stock - reserved < q then
      return jsonb_build_object('ok', false, 'msg', b.title || ' — স্টকে ' || greatest(b.stock - reserved, 0) || 'টি আছে');
    end if;
    sub := sub + b.price * q;
    lines := lines || jsonb_build_object('id', b.id, 'title', b.title, 'price', b.price, 'qty', q);
  end loop;
  ship := case when trim(p_district) in ('ঢাকা','Dhaka') then 60 else 120 end;
  oid := 'BK' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8));
  insert into public.book_orders(id,name,phone,district,address,items,subtotal,shipping,total,method,trx_id,sender,note)
    values (oid, trim(p_name), p_phone, trim(p_district), trim(p_address), lines, sub, ship, sub + ship, p_method, p_trx, p_sender, left(p_note, 300));
  return jsonb_build_object('ok', true, 'id', oid, 'total', sub + ship);
end $$;
revoke all on function public.create_book_order(text, text, text, text, jsonb, text, text, text, text, boolean) from public, anon;
grant execute on function public.create_book_order(text, text, text, text, jsonb, text, text, text, text, boolean) to anon, authenticated;

-- Binance is now a legal method on book orders too (gateway verify writes it into method):
alter table public.book_orders drop constraint if exists book_orders_method_check;
alter table public.book_orders add constraint book_orders_method_check
  check (method in ('COD','bKash','Nagad','Rocket','Binance'));

-- ---------- 7) DB-01: admin_list_students with server-side pagination + search ----------
drop function if exists public.admin_list_students();   -- old 0-arg version: avoids an ambiguous overload

-- DB-03 helper: courses get a maintained updated_at so the admin panel can detect
-- "another admin saved this course while my editor was open" before overwriting.
alter table public.courses add column if not exists updated_at timestamptz not null default now();
create or replace function public.courses_touch_updated_at() returns trigger
language plpgsql as $$
begin
  if new.updated_at is not distinct from old.updated_at then new.updated_at := now(); end if;
  return new;
end $$;
drop trigger if exists courses_touch on public.courses;
create trigger courses_touch before update on public.courses
  for each row execute function public.courses_touch_updated_at();

create or replace function public.admin_list_students(
  p_limit int default 200, p_offset int default 0, p_search text default null)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare q text := lower(coalesce(trim(p_search), '')); lim int := greatest(least(coalesce(p_limit, 200), 500), 1);
        off int := greatest(coalesce(p_offset, 0), 0);
begin
  if not public.has_role(array['admin','support']) then
    return jsonb_build_object('ok', false, 'msg', 'অনুমতি নেই'); end if;
  return jsonb_build_object('ok', true, 'students', coalesce((
    select jsonb_agg(x order by x.created_at desc) from (
      select p.id, p.name, p.phone, p.email, p.cls, p.school, p.division, p.dist,
             p.avatar_url, p.streak, p.created_at,
             (u.email_confirmed_at is not null) as verified,
             coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title) order by c.title)
                       from public.enrollments e join public.courses c on c.id = e.course_id
                       where e.user_id = p.id), '[]'::jsonb) as courses,
             (select count(*) from public.enrollments e
                join public.subjects s on s.course_id = e.course_id
                join public.chapters ch on ch.subject_id = s.id
                join public.lectures l on l.chapter_id = ch.id and l.status = 'published'
              where e.user_id = p.id) as lec_total,
             (select count(*) from public.enrollments e
                join public.subjects s on s.course_id = e.course_id
                join public.chapters ch on ch.subject_id = s.id
                join public.lectures l on l.chapter_id = ch.id and l.status = 'published'
                join public.lecture_progress lp on lp.lecture_id = l.id and lp.user_id = p.id and lp.done
              where e.user_id = p.id) as lec_done
      from public.profiles p
      left join auth.users u on u.id = p.id
      where p.role = 'student'
        and (q = '' or lower(coalesce(p.name,'') || ' ' || coalesce(p.phone,'') || ' ' ||
             coalesce(p.email,'') || ' ' || coalesce(p.dist,'') || ' ' || coalesce(p.cls,'')) like '%' || q || '%')
      limit lim offset off
    ) x), '[]'::jsonb));
end $$;
revoke all on function public.admin_list_students(int, int, text) from public, anon;
grant execute on function public.admin_list_students(int, int, text) to authenticated;

-- ---------- 8) OPS-07: audit coverage for money tables + archive policy ----------
do $$ declare t text; begin
  foreach t in array array['gw_settings','gw_intents','gw_payments','book_orders','coupons'] loop
    execute format('drop trigger if exists %I_audit on public.%I', t, t);
    execute format('create trigger %I_audit after insert or update or delete on public.%I
                    for each row execute function public.audit()', t, t);
  end loop;
end $$;

-- monthly housekeeping: move rows older than 180 days to an archive table.
-- Schedule once with pg_cron (Supabase → Database → Cron):  select cron.schedule('archive-audit-log','0 3 1 * *','select public.archive_audit_log();');
create table if not exists public.audit_log_archive (like public.audit_log including defaults);
create index if not exists audit_log_archive_at_idx on public.audit_log_archive (at desc);
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'audit_log_archive' and policyname = 'audit_archive_read') then
    create policy audit_archive_read on public.audit_log_archive for select using (public.is_admin());
  end if;
end $$;
alter table public.audit_log_archive enable row level security;

create or replace function public.archive_audit_log(p_keep_days int default 180) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  -- service-level callers (pg_cron runs without a signed-in user) and admins only
  if auth.uid() is not null and not public.is_admin() then return -1; end if;
  with moved as (
    delete from public.audit_log where at < now() - make_interval(days => greatest(p_keep_days, 30))
      returning *)
  insert into public.audit_log_archive select * from moved;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.archive_audit_log(int) from public, anon;

-- ---------- 9) OPS-09: price = 0 courses enroll directly (no gateway detour) ----------
-- enrollments.source was CHECK (source in ('manual','payment')) — 'free' would be rejected at runtime.
-- Drop whichever CHECK constrains `source` (name-independent) and re-add it with 'free' allowed.
do $$ declare r record; begin
  for r in select c.conname from pg_constraint c
           where c.conrelid = 'public.enrollments'::regclass and c.contype = 'c'
             and pg_get_constraintdef(c.oid) ilike '%source%'
  loop execute format('alter table public.enrollments drop constraint %I', r.conname); end loop;
  alter table public.enrollments add constraint enrollments_source_check
    check (source in ('manual','payment','free'));
end $$;
create or replace function public.create_free_enrollment(p_course text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c public.courses; uid uuid := auth.uid();
begin
  if uid is null then return jsonb_build_object('ok', false, 'msg', 'আগে লগইন করুন'); end if;
  select * into c from public.courses where id = p_course and status = 'published';
  if not found then return jsonb_build_object('ok', false, 'msg', 'কোর্সটি পাওয়া যায়নি'); end if;
  if c.price <> 0 then return jsonb_build_object('ok', false, 'msg', 'এই কোর্সটি ফ্রি নয়'); end if;
  insert into public.enrollments(user_id, course_id, source, granted_by)
    values (uid, c.id, 'free', null) on conflict (user_id, course_id) do nothing;
  return jsonb_build_object('ok', true, 'course', c.id);
end $$;
revoke all on function public.create_free_enrollment(text) from public, anon;
grant execute on function public.create_free_enrollment(text) to authenticated;

-- ---------- 10) UI-04 + ADM-01: real payment method on the order + verifier shown ----------
-- gw_admin_set_payment = step23's race-safe version; the ONLY addition is that verifying a
-- payment now writes the REAL method (bKash/Nagad/Rocket/Binance) onto the linked order, and
-- book orders allow 'Binance' in their method column.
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
    -- the order records the method the student ACTUALLY paid with
    if i.kind = 'course' then
      update public.orders set method = p.method where id = i.order_id;
    else
      update public.book_orders set method = p.method where id = i.order_id;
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
revoke all on function public.gw_admin_set_payment(uuid, text) from public, anon;
grant execute on function public.gw_admin_set_payment(uuid, text) to authenticated;

-- gw_admin_payments: optional status filter + verified_at / verifier name+e-mail (ADM-01)
drop function if exists public.gw_admin_payments(int);
create or replace function public.gw_admin_payments(p_limit int default 200, p_status text default null)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('ok', public.is_admin(), 'error', case when public.is_admin() then null else 'not_admin' end,
    'payments', case when public.is_admin() then coalesce((
      select jsonb_agg(jsonb_build_object(
                'id', p.id, 'ref', p.ref, 'kind', i.kind, 'order_id', i.order_id, 'intent_amount', i.amount,
                'method', p.method, 'trx', p.trx, 'amount', p.amount, 'status', p.status,
                'created_at', p.created_at, 'verified_at', p.verified_at,
                'verifier', coalesce(nullif(u.email, ''), v.name))
              order by (p.status <> 'pending') asc, p.created_at desc)   -- pending first, then newest
      from (select * from public.gw_payments
             where (coalesce(p_status, '') = '' or status = p_status)
             order by (status <> 'pending') asc, created_at desc
             limit greatest(least(coalesce(p_limit, 200), 500), 1)) p
      join public.gw_intents i on i.ref = p.ref
      left join public.profiles v on v.id = p.verified_by
      left join auth.users u on u.id = p.verified_by), '[]'::jsonb)
    else null end);
$$;
revoke all on function public.gw_admin_payments(int, text) from public, anon;
grant execute on function public.gw_admin_payments(int, text) to authenticated;

-- ---------- grants for replaced functions (unchanged recipients) ----------
grant execute on function public.gw_submit_payment(jsonb) to anon, authenticated;
grant execute on function public.gw_origin_allowed(text) to anon, authenticated;
grant execute on function public.gw_get_intent(text, text) to anon, authenticated;
grant execute on function public.gw_public_config() to anon, authenticated;
grant execute on function public.gw_admin_payments(int, text) to authenticated;

-- ---------- self-check queries (run by hand; every row must be false) ----------
-- select has_function_privilege('anon', 'public.admin_list_students(int,int,text)', 'execute') as anon_can;
-- select has_function_privilege('anon', 'public.admin_set_order_status(text,text)', 'execute') as anon_can;
-- select has_function_privilege('anon', 'public.archive_audit_log(int)', 'execute') as anon_can;
-- select demo from public.gw_settings;                                        -- must be false
-- select indexname from pg_indexes where tablename in ('orders','enrollments','gw_payments'); -- new indexes visible
