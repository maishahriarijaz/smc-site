-- Step 18: coupons managed from the admin panel + validate_coupon hardening.
-- Run once after step7 and step12 (a fresh install runs it too). Safe to re-run.
--
-- 1) validate_coupon was callable by anonymous visitors (the default PUBLIC grant) and had no
--    guess limit, so anyone could try codes in a loop. Now: signed-in users only, and a user
--    who submits 10 unknown codes within 10 minutes is blocked for the rest of that window.
-- 2) The admin coupon screen used browser-only demo data. It now reads and writes public.coupons
--    directly (admin-only RLS from step7). Two things the screen needs are added here:
--    a minimum course price (min_price) and sanity checks on new/changed rows.

-- ---- minimum course price (0 = no minimum) ----
alter table public.coupons add column if not exists min_price int not null default 0;

-- ---- sanity checks; NOT VALID = existing rows are left alone, new and edited rows must pass ----
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'coupons_code_fmt') then
    alter table public.coupons add constraint coupons_code_fmt
      check (code ~ '^[A-Z0-9_-]{3,20}$') not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'coupons_has_discount') then
    alter table public.coupons add constraint coupons_has_discount
      check ((percent is not null or flat is not null) and coalesce(flat, 1) > 0) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'coupons_limits_ok') then
    alter table public.coupons add constraint coupons_limits_ok
      check (min_price >= 0 and per_user >= 1 and (max_uses is null or max_uses >= 1)) not valid;
  end if;
end $$;

-- ---- failed-guess log: written only by validate_coupon, readable by nobody through the API ----
create table if not exists public.coupon_attempts (
  id bigserial primary key,
  user_id uuid not null,
  at timestamptz not null default now()
);
create index if not exists coupon_attempts_user_at on public.coupon_attempts (user_id, at);
alter table public.coupon_attempts enable row level security;      -- no policy on purpose
revoke all on public.coupon_attempts from anon, authenticated;

create or replace function public.validate_coupon(p_code text, p_price int) returns jsonb
  language plpgsql security definer set search_path = public as $$
declare c public.coupons; d int; uid uuid := auth.uid(); k text := upper(trim(coalesce(p_code, '')));
begin
  if uid is null then return jsonb_build_object('ok', false, 'msg', 'আগে লগইন করুন'); end if;
  if k = '' or p_price is null or p_price < 0 then
    return jsonb_build_object('ok', false, 'msg', 'কুপন সঠিক নয়'); end if;
  if (select count(*) from coupon_attempts where user_id = uid and at > now() - interval '10 minutes') >= 10 then
    return jsonb_build_object('ok', false, 'msg', 'অনেকবার ভুল কুপন দেওয়া হয়েছে, কিছুক্ষণ পরে আবার চেষ্টা করুন');
  end if;
  select * into c from coupons where code = k and active;
  if not found then
    delete from coupon_attempts where user_id = uid and at < now() - interval '1 day';
    insert into coupon_attempts(user_id) values (uid);
    return jsonb_build_object('ok', false, 'msg', 'কুপন সঠিক নয়');
  end if;
  if c.expires_at is not null and c.expires_at < now() then return jsonb_build_object('ok', false, 'msg', 'কুপনের মেয়াদ শেষ'); end if;
  if c.max_uses is not null and c.used >= c.max_uses then return jsonb_build_object('ok', false, 'msg', 'কুপনের লিমিট শেষ'); end if;
  if p_price < c.min_price then
    return jsonb_build_object('ok', false, 'msg',
      'এই কুপনের জন্য কোর্সের মূল্য কমপক্ষে ৳' || translate(c.min_price::text, '0123456789', '০১২৩৪৫৬৭৮৯') || ' হতে হবে'); end if;
  if (select count(*) from coupon_uses where code = c.code and user_id = uid) >= c.per_user then
    return jsonb_build_object('ok', false, 'msg', 'এই কুপন আগেই ব্যবহার করা হয়েছে'); end if;
  d := least(p_price, coalesce(round(p_price * c.percent / 100.0), 0) + coalesce(c.flat, 0));
  return jsonb_build_object('ok', true, 'discount', d, 'msg', 'কুপন প্রয়োগ হয়েছে');
end $$;

revoke all on function public.validate_coupon(text, int) from public, anon;
grant execute on function public.validate_coupon(text, int) to authenticated;

-- Same default-PUBLIC problem on the step7 exam/device functions: step7 granted them to `authenticated`
-- but never removed the PUBLIC grant, so anonymous visitors could call them (exam_ranking even returns
-- student names and scores). No page in this package calls them, so this changes nothing visible.
revoke all on function public.start_exam(uuid), public.submit_exam(uuid, jsonb), public.exam_ranking(uuid),
  public.my_exam_results(), public.register_device(text) from public, anon;
grant execute on function public.start_exam(uuid), public.submit_exam(uuid, jsonb), public.exam_ranking(uuid),
  public.my_exam_results(), public.register_device(text) to authenticated;

-- Check (anon_can must be false, signed_in_can true):
--   select has_function_privilege('anon', 'public.validate_coupon(text,int)', 'execute') as anon_can,
--          has_function_privilege('authenticated', 'public.validate_coupon(text,int)', 'execute') as signed_in_can;
