-- Step 11: live numbers for the admin dashboard tiles. Run once (after step7). Safe to re-run.
-- One call returns exact totals, so the tiles never depend on a capped list or demo data.
create or replace function public.admin_dashboard_counts() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_role(array['admin','editor','support']) then
    return jsonb_build_object('ok', false, 'msg', 'অনুমতি নেই'); end if;
  return jsonb_build_object('ok', true,
    'students',       (select count(*) from public.profiles    where role = 'student'),
    'orders',         (select count(*) from public.orders),
    'pending_orders', (select count(*) from public.orders      where status = 'pending'),
    'paid_revenue',   (select coalesce(sum(amount), 0) from public.orders where status in ('success','shipped')),
    'enrollments',    (select count(*) from public.enrollments));
end $$;
revoke all on function public.admin_dashboard_counts() from public, anon;
grant execute on function public.admin_dashboard_counts() to authenticated;
