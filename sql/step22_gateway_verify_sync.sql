-- Step 22: gateway "verify" now also approves the order.  Run once after step10, step15 and step21 (safe to re-run).
--   gw_admin_set_payment(p_id, p_status) used to change only gw_payments.status.  Now, in the SAME transaction:
--     verified  -> the order is approved
--                    course order : admin_set_order_status(order, 'success')  (grants the course enrollment)
--                    book order   : status pending -> confirmed + payment marked verified (a shipped/delivered order keeps its status)
--                  and the payment link (gw_intents) becomes 'paid'
--     rejected  -> the payment link is freed so the student can send a new TrxID; the order stays pending.
--                  If the payment had been verified before, the order goes back to pending (enrollment removed / stock returned)
--     pending   -> same revert as above, the link goes back to 'pending'
--   If the order cannot be approved (for example a course order with no student attached) nothing is changed and
--   the admin sees the reason.  The answer carries "order_synced": true so the admin panel knows it need not repeat the step.

create or replace function public.gw_admin_set_payment(p_id uuid, p_status text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare p public.gw_payments; i public.gw_intents; r jsonb; bs text; cs text;
begin
  if not public.is_admin() then return jsonb_build_object('ok', false, 'error', 'not_admin'); end if;
  if p_status not in ('pending','verified','rejected') then
    return jsonb_build_object('ok', false, 'error', 'bad_status'); end if;
  select * into p from public.gw_payments where id = p_id for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  select * into i from public.gw_intents where ref = p.ref;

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
  elsif p.status = 'verified' then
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
    /* a rejected payment frees the link so the customer can submit a new transaction ID */
    update public.gw_intents set status = 'open' where ref = p.ref and status in ('pending','paid');
  else
    update public.gw_intents set status = 'pending' where ref = p.ref and status in ('open','paid');
  end if;
  return jsonb_build_object('ok', true, 'order_synced', true);
end $$;

grant execute on function public.gw_admin_set_payment(uuid, text) to authenticated;
