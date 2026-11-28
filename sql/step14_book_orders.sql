-- Step 14: real book orders (guest checkout, Bangladesh flow). Run once after step2 and step10 (safe to re-run).
create table if not exists public.book_orders (
  id text primary key, name text not null, phone text not null, district text not null, address text not null,
  items jsonb not null, subtotal int not null, shipping int not null, total int not null,
  method text not null check (method in ('COD','bKash','Nagad','Rocket')),
  trx_id text, sender text, note text, courier text, tracking text,
  status text not null default 'pending' check (status in ('pending','confirmed','shipped','delivered','cancelled')),
  created_at timestamptz not null default now()
);
alter table public.book_orders enable row level security;
drop policy if exists bo_admin on public.book_orders;
create policy bo_admin on public.book_orders for all using (public.is_admin()) with check (public.is_admin());

-- Prices, stock and delivery charge are computed here; the browser's numbers are never trusted.
create or replace function public.create_book_order(p_name text, p_phone text, p_district text, p_address text,
  p_items jsonb, p_method text, p_trx text default null, p_sender text default null, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare it jsonb; b public.books; sub int := 0; ship int; oid text; q int; lines jsonb := '[]'::jsonb;
begin
  if length(trim(coalesce(p_name,''))) < 2 or length(trim(coalesce(p_address,''))) < 8 or length(trim(coalesce(p_district,''))) < 2
    then return jsonb_build_object('ok', false, 'msg', 'নাম, জেলা ও ঠিকানা সঠিক নয়'); end if;
  if coalesce(p_phone,'') !~ '^01[3-9][0-9]{8}$' then return jsonb_build_object('ok', false, 'msg', 'মোবাইল নম্বর সঠিক নয়'); end if;
  if p_method not in ('COD','bKash','Nagad','Rocket') then return jsonb_build_object('ok', false, 'msg', 'পেমেন্ট মাধ্যম সঠিক নয়'); end if;
  if p_method <> 'COD' and (coalesce(p_trx,'') !~ '^[A-Za-z0-9]{8,12}$' or coalesce(p_sender,'') !~ '^01[3-9][0-9]{8}$')
    then return jsonb_build_object('ok', false, 'msg', 'TrxID ও পেমেন্ট নম্বর দিন'); end if;
  if (select count(*) from public.book_orders where phone = p_phone and status = 'pending') >= 5
    then return jsonb_build_object('ok', false, 'msg', 'অনেকগুলো অর্ডার অপেক্ষায় আছে, আমরা শীঘ্রই কল করব'); end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 10
    then return jsonb_build_object('ok', false, 'msg', 'কার্ট খালি'); end if;
  for it in select * from jsonb_array_elements(p_items) loop
    q := least(greatest(coalesce((it->>'qty')::int, 0), 0), 10);
    select * into b from public.books where id = it->>'id' and status = 'pub';
    if not found or q < 1 then return jsonb_build_object('ok', false, 'msg', 'একটি বই পাওয়া যায়নি'); end if;
    if b.stock < q then return jsonb_build_object('ok', false, 'msg', b.title || ' — স্টকে ' || b.stock || 'টি আছে'); end if;
    sub := sub + b.price * q;
    lines := lines || jsonb_build_object('id', b.id, 'title', b.title, 'price', b.price, 'qty', q);
  end loop;
  ship := case when trim(p_district) in ('ঢাকা','Dhaka') then 60 else 120 end;
  oid := 'BK' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8));
  insert into public.book_orders(id,name,phone,district,address,items,subtotal,shipping,total,method,trx_id,sender,note)
    values (oid, trim(p_name), p_phone, trim(p_district), trim(p_address), lines, sub, ship, sub + ship, p_method, p_trx, p_sender, left(p_note, 300));
  return jsonb_build_object('ok', true, 'id', oid, 'total', sub + ship);
end $$;

-- Customer tracking: needs both the order id and the phone number.
create or replace function public.track_book_order(p_id text, p_phone text) returns jsonb
language sql security definer set search_path = public as $$
  select coalesce((select jsonb_build_object('ok', true, 'status', status, 'total', total, 'courier', courier,
    'tracking', tracking, 'items', items, 'date', created_at) from public.book_orders
    where id = upper(trim(p_id)) and phone = p_phone), jsonb_build_object('ok', false, 'msg', 'অর্ডার পাওয়া যায়নি'));
$$;
grant execute on function public.create_book_order(text,text,text,text,jsonb,text,text,text,text) to anon, authenticated;
grant execute on function public.track_book_order(text,text) to anon, authenticated;
