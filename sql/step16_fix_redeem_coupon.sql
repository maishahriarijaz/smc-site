-- Step 16: lock down redeem_coupon (security fix). Run once on a database that already ran step7.
-- Safe to re-run. A fresh install gets the same result from step7.
--
-- Problem: redeem_coupon was granted to every signed-in user (and, through the default PUBLIC grant,
-- to anonymous callers too), so anyone could call it in a loop and use up any coupon's limit.
-- Fix: only create_course_order (step12, security definer, runs as the owner) may call it, and the
-- limit is now checked inside the same UPDATE so two orders cannot both take the last use.
create or replace function public.redeem_coupon(p_code text) returns void
  language plpgsql security definer set search_path = public as $$
declare k text := upper(trim(p_code));
begin
  update coupons set used = used + 1
    where code = k and active and (max_uses is null or used < max_uses);
  if not found then raise exception 'কুপনের লিমিট শেষ'; end if;
  insert into coupon_uses(code, user_id) values (k, auth.uid());
end $$;

revoke all on function public.redeem_coupon(text) from public, anon, authenticated;

-- Check (both rows must say false):
--   select has_function_privilege('anon', 'public.redeem_coupon(text)', 'execute') as anon_can,
--          has_function_privilege('authenticated', 'public.redeem_coupon(text)', 'execute') as signed_in_can;
