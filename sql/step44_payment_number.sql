-- step44_payment_number.sql  (idempotent; apply BEFORE uploading the new admin/index.html)
-- Every submitted payment gets a permanent running number: #01, #02, #03 ... (oldest = #01, never reused, never reshuffled).
--   * gw_payments.pay_no   : filled automatically for every NEW payment (sequence default)
--   * existing payments    : numbered once, oldest first, in this script
--   * gw_admin_payments()  : step41's version with ONE change - each row also returns 'pay_no'
-- Nothing else changes. If you skip this file the admin panel still works: it numbers the loaded payments itself
-- (oldest = #01), but then the numbers can shift when old rows fall outside the list.

create sequence if not exists public.gw_payments_no_seq;
alter table public.gw_payments add column if not exists pay_no bigint;

-- number the existing rows once (oldest first), continuing after any number already given
with n as (
  select id, row_number() over (order by created_at, id) as rn
    from public.gw_payments where pay_no is null
)
update public.gw_payments p
   set pay_no = n.rn + coalesce((select max(x.pay_no) from public.gw_payments x), 0)
  from n where p.id = n.id;

select setval('public.gw_payments_no_seq', coalesce((select max(pay_no) from public.gw_payments), 0) + 1, false);
alter table public.gw_payments alter column pay_no set default nextval('public.gw_payments_no_seq');
create unique index if not exists gw_payments_pay_no_key on public.gw_payments (pay_no);

create or replace function public.gw_admin_payments(p_limit int default 200, p_status text default null)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('ok', public.is_admin(), 'error', case when public.is_admin() then null else 'not_admin' end,
    'payments', case when public.is_admin() then coalesce((
      select jsonb_agg(jsonb_build_object(
                'id', p.id, 'pay_no', p.pay_no, 'ref', p.ref, 'kind', i.kind, 'order_id', i.order_id, 'intent_amount', i.amount,
                'method', p.method, 'trx', p.trx, 'amount', p.amount, 'status', p.status,
                'created_at', p.created_at, 'verified_at', p.verified_at,
                'verifier', coalesce(nullif(u.email, ''), v.name),
                'order_status', coalesce(o.status, bo.status),
                'payment_status', coalesce(o.payment_status, bo.payment_status),
                'student_name', coalesce(o.student_name, bo.name),
                'phone', coalesce(o.phone, bo.phone),
                'item', coalesce(o.item, case when bo.id is not null then 'বই অর্ডার (' || coalesce(jsonb_array_length(bo.items), 0)::text || 'টি)' else null end))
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

revoke all on function public.gw_admin_payments(int, text) from public;
grant execute on function public.gw_admin_payments(int, text) to authenticated;
