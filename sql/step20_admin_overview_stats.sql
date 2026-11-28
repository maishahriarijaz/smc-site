-- Step 20: real numbers for the admin overview chart and the "course enrollment status" bars (audit #5).
-- Run once after step7 (has_role), step10 (orders), step14 and step15 (book_orders). Safe to re-run.
--
-- Before this the live admin drew a fixed demo revenue curve and showed "enrolled base number x price" as revenue.
-- admin_overview_stats() returns, in one call:
--   d7  : last 7 days, one bucket per day
--   d30 : last 30 days, six buckets of 5 days
--   y1  : last 12 months, one bucket per month
--       each = { starts: [YYYY-MM-DD, ...], c: [course revenue, ...], b: [book sales, ...] }   (taka, Asia/Dhaka days)
--   courses : [ { id, enrolled, revenue } ]   enrolled = real enrollment rows, revenue = verified course payments
--
-- What is counted:
--   course revenue = orders.type = 'course' with status success / shipped (same rule as admin_dashboard_counts), by order date
--   book sales     = book_orders.total with status confirmed / shipped / delivered (not pending, not cancelled)
--                    + any older orders.type = 'book' rows that are success / shipped
-- Returns {"ok": true, ...} or {"ok": false, "msg": "..."}; the caller's role is checked here.

create or replace function public.admin_overview_stats() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare d date := (now() at time zone 'Asia/Dhaka')::date; series jsonb; crs jsonb;
begin
  if not public.has_role(array['admin','editor','support']) then
    return jsonb_build_object('ok', false, 'msg', 'অনুমতি নেই'); end if;

  with b as (
    select 'd7'::text as k, (d - 7 + i)::date as s, (d - 6 + i)::date as e, i::bigint as ord
      from generate_series(1, 7) as i
    union all
    select 'd30', (d - 34 + 5 * i)::date, (d - 29 + 5 * i)::date, i::bigint
      from generate_series(1, 6) as i
    union all
    select 'y1',
           (date_trunc('month', d::timestamp) - make_interval(months => 12 - i))::date,
           (date_trunc('month', d::timestamp) - make_interval(months => 11 - i))::date,
           i::bigint
      from generate_series(1, 12) as i
  ), v as (
    select b.k, b.ord, b.s,
      coalesce((select sum(o.amount) from public.orders o
                 where o.type = 'course' and o.status in ('success', 'shipped')
                   and (o.created_at at time zone 'Asia/Dhaka')::date >= b.s
                   and (o.created_at at time zone 'Asia/Dhaka')::date <  b.e), 0) as c,
      coalesce((select sum(x.total) from public.book_orders x
                 where x.status in ('confirmed', 'shipped', 'delivered')
                   and (x.created_at at time zone 'Asia/Dhaka')::date >= b.s
                   and (x.created_at at time zone 'Asia/Dhaka')::date <  b.e), 0)
      + coalesce((select sum(o.amount) from public.orders o
                 where o.type = 'book' and o.status in ('success', 'shipped')
                   and (o.created_at at time zone 'Asia/Dhaka')::date >= b.s
                   and (o.created_at at time zone 'Asia/Dhaka')::date <  b.e), 0) as bk
    from b
  )
  select jsonb_object_agg(q.k, q.x) into series from (
    select v.k, jsonb_build_object(
             'starts', jsonb_agg(to_char(v.s, 'YYYY-MM-DD') order by v.ord),
             'c',      jsonb_agg(v.c  order by v.ord),
             'b',      jsonb_agg(v.bk order by v.ord)) as x
    from v group by v.k) q;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', c.id,
           'enrolled', (select count(*) from public.enrollments e where e.course_id = c.id),
           'revenue',  coalesce((select sum(o.amount) from public.orders o
                                  where o.course_id = c.id and o.type = 'course' and o.status in ('success', 'shipped')), 0))
         order by c.sort, c.title), '[]'::jsonb)
    into crs from public.courses c;

  return jsonb_build_object('ok', true, 'd7', series->'d7', 'd30', series->'d30', 'y1', series->'y1', 'courses', crs);
end $$;

revoke all on function public.admin_overview_stats() from public, anon;
grant execute on function public.admin_overview_stats() to authenticated;

-- Check (anon_can must be false):
--   select has_function_privilege('anon', 'public.admin_overview_stats()', 'execute') as anon_can;
