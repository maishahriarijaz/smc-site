-- =====================================================================
-- SMC step27 — Part A "dead controls" fixes (v16.4)
-- Run ONCE in Supabase SQL Editor after step26. Safe to re-run.
--
-- Fixes:
--   A1  Delivery charge is no longer hardcoded (৳60/৳120). The final
--       create_book_order() now reads pub.contact.shipInside / shipOutside
--       (Admin → Website Settings → বই ডেলিভারি) and falls back to 60/120
--       when the keys are missing or invalid.
--   A6  Real book waitlist: new table book_waitlist + join_book_waitlist()
--       RPC so "প্রকাশ হলে জানাও" on the site stores the phone number for
--       real (the old sheet faked the success and threw the number away).
-- =====================================================================

-- ------------------------------------------------------------------
-- 1) A1 — create_book_order with configurable delivery charge
--    Same logic as step26 (stock reservation, TrxID reuse guard,
--    pending limit). Only the `ship` line changed.
-- ------------------------------------------------------------------
create or replace function public.create_book_order(p_name text, p_phone text, p_district text, p_address text,
  p_items jsonb, p_method text, p_trx text default null, p_sender text default null, p_note text default null,
  p_pending_payment boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare it jsonb; b public.books; sub int := 0; ship int; oid text; q int; lines jsonb := '[]'::jsonb; reserved int;
        t text := null;
        cfg jsonb; ship_in int; ship_out int;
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

  -- A1: delivery charge from Admin → Website Settings (pub.contact.shipInside / shipOutside).
  -- A missing/invalid key keeps the old behaviour (৳60 inside Dhaka, ৳120 outside).
  select value into cfg from public.site_settings where key = 'pub.contact';
  ship_in  := case when jsonb_typeof(cfg->'shipInside')  = 'number' then greatest((cfg->>'shipInside')::int,  0) else 60  end;
  ship_out := case when jsonb_typeof(cfg->'shipOutside') = 'number' then greatest((cfg->>'shipOutside')::int, 0) else 120 end;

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
  ship := case when trim(p_district) in ('ঢাকা','Dhaka') then ship_in else ship_out end;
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

-- ------------------------------------------------------------------
-- 2) A6 — book waitlist: real storage for "প্রকাশ হলে জানাও"
-- ------------------------------------------------------------------
create table if not exists public.book_waitlist (
  id bigint generated always as identity primary key,
  book_id text not null references public.books(id) on delete cascade,
  phone text not null check (phone ~ '^01[3-9][0-9]{8}$'),
  created_at timestamptz not null default now(),
  unique (book_id, phone)
);
alter table public.book_waitlist enable row level security;

drop policy if exists book_waitlist_admin_read on public.book_waitlist;
create policy book_waitlist_admin_read on public.book_waitlist for select using (public.is_admin());
-- no insert/update/delete policies: writes go only through join_book_waitlist()

create index if not exists book_waitlist_book_idx on public.book_waitlist(book_id);
create index if not exists book_waitlist_phone_idx on public.book_waitlist(phone, created_at desc);

create or replace function public.join_book_waitlist(p_book text, p_phone text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare b public.books; recent int;
begin
  if coalesce(p_phone,'') !~ '^01[3-9][0-9]{8}$'
    then return jsonb_build_object('ok', false, 'msg', 'মোবাইল নম্বর সঠিক নয়'); end if;
  select * into b from public.books where id = trim(p_book) and status <> 'hidden';
  if not found then return jsonb_build_object('ok', false, 'msg', 'বইটি পাওয়া যায়নি'); end if;

  -- light anti-spam: one phone can join at most 5 waitlists in 10 minutes
  select count(*) into recent from public.book_waitlist
    where phone = p_phone and created_at > now() - interval '10 minutes';
  if recent >= 5 then return jsonb_build_object('ok', false, 'msg', 'অনেকবার চেষ্টা হয়েছে, একটু পরে আবার করুন'); end if;

  insert into public.book_waitlist(book_id, phone) values (b.id, p_phone)
    on conflict (book_id, phone) do nothing;
  if found then
    update public.books set waitlist = waitlist + 1 where id = b.id;
    return jsonb_build_object('ok', true, 'already', false);
  end if;
  return jsonb_build_object('ok', true, 'already', true);
end $$;
revoke all on function public.join_book_waitlist(text, text) from public;
grant execute on function public.join_book_waitlist(text, text) to anon, authenticated;

-- Done. Admin → বইসমূহ → "ওয়েটলিস্ট" button shows the collected numbers.
