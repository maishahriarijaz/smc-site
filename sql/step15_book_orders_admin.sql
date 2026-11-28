-- Step 15: admin side of book orders. Run once after step14 and step10 (safe to re-run).
-- Adds fulfilment fields + admin_update_book_order(): status, payment check, courier, tracking, admin note.
-- Stock is reduced when an order is first confirmed/shipped/delivered and given back if it is cancelled later.
alter table public.book_orders add column if not exists pay_verified boolean not null default false;
alter table public.book_orders add column if not exists admin_note text;
alter table public.book_orders add column if not exists stock_applied boolean not null default false;
alter table public.book_orders add column if not exists confirmed_at timestamptz;
alter table public.book_orders add column if not exists shipped_at timestamptz;
alter table public.book_orders add column if not exists delivered_at timestamptz;
alter table public.book_orders add column if not exists cancelled_at timestamptz;
alter table public.book_orders add column if not exists updated_at timestamptz not null default now();
create index if not exists book_orders_created_idx on public.book_orders (created_at desc);
create index if not exists book_orders_status_idx on public.book_orders (status);

create or replace function public.admin_update_book_order(
  p_id text, p_status text default null, p_courier text default null, p_tracking text default null,
  p_note text default null, p_pay_verified boolean default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare o public.book_orders; it jsonb; b public.books; q int; active boolean; was_active boolean;
begin
  if not public.has_role(array['admin','support']) then
    return jsonb_build_object('ok', false, 'msg', 'অনুমতি নেই'); end if;
  select * into o from public.book_orders where id = p_id for update;
  if not found then return jsonb_build_object('ok', false, 'msg', 'অর্ডার পাওয়া যায়নি'); end if;
  if p_status is not null and p_status not in ('pending','confirmed','shipped','delivered','cancelled') then
    return jsonb_build_object('ok', false, 'msg', 'স্ট্যাটাস সঠিক নয়'); end if;

  if p_status is not null and p_status <> o.status then
    active := p_status in ('confirmed','shipped','delivered');
    was_active := o.stock_applied;
    if active and not was_active then
      -- check every line first, then take the stock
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
    -- cash on delivery: the money is verified once the parcel is delivered
    if p_status = 'delivered' and o.method = 'COD' then
      update public.book_orders set pay_verified = true where id = p_id; end if;
  end if;

  update public.book_orders set
    courier = case when p_courier is null then courier else nullif(trim(p_courier), '') end,
    tracking = case when p_tracking is null then tracking else nullif(trim(p_tracking), '') end,
    admin_note = case when p_note is null then admin_note else nullif(left(p_note, 500), '') end,
    pay_verified = coalesce(p_pay_verified, pay_verified),
    updated_at = now()
    where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.admin_update_book_order(text,text,text,text,text,boolean) from public, anon;
grant execute on function public.admin_update_book_order(text,text,text,text,text,boolean) to authenticated;

-- Admin delete (cancelled / spam orders only; gives stock back first if needed).
create or replace function public.admin_delete_book_order(p_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare o public.book_orders; it jsonb;
begin
  if not public.has_role(array['admin']) then return jsonb_build_object('ok', false, 'msg', 'অনুমতি নেই'); end if;
  select * into o from public.book_orders where id = p_id for update;
  if not found then return jsonb_build_object('ok', false, 'msg', 'অর্ডার পাওয়া যায়নি'); end if;
  if o.stock_applied then
    for it in select * from jsonb_array_elements(o.items) loop
      update public.books set stock = stock + (it->>'qty')::int where id = it->>'id';
    end loop;
  end if;
  delete from public.book_orders where id = p_id;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.admin_delete_book_order(text) from public, anon;
grant execute on function public.admin_delete_book_order(text) to authenticated;

-- Customer tracking now also returns the timeline dates and delivery details.
create or replace function public.track_book_order(p_id text, p_phone text) returns jsonb
language sql security definer set search_path = public as $$
  select coalesce((select jsonb_build_object('ok', true, 'id', id, 'status', status, 'total', total, 'subtotal', subtotal,
    'shipping', shipping, 'method', method, 'courier', courier, 'tracking', tracking, 'items', items, 'date', created_at,
    'confirmed_at', confirmed_at, 'shipped_at', shipped_at, 'delivered_at', delivered_at, 'cancelled_at', cancelled_at,
    'district', district) from public.book_orders
    where id = upper(trim(p_id)) and phone = p_phone), jsonb_build_object('ok', false, 'msg', 'অর্ডার পাওয়া যায়নি'));
$$;
grant execute on function public.track_book_order(text,text) to anon, authenticated;
