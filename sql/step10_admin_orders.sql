-- Step 10: admin order approval on the server. Run after step7 (needs has_role). Safe to re-run.
-- admin_set_order_status: changes an order's status and, in the same transaction,
--   * course order becomes paid  -> grants the enrollment (source 'payment')
--   * course order stops being paid -> removes that payment enrollment
--   * book order becomes paid / stops being paid -> stock -1 / +1 (books matched by title = order item)
-- admin_approve_order(p_order) = admin_set_order_status(p_order, 'success').
-- Both return {"ok": true|false, "msg": "..."}.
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
      update public.books set stock = greatest(stock - 1, 0) where title = o.item;
    end if;
  elsif was_paid and not now_paid then
    if o.type = 'course' then
      delete from public.enrollments where user_id = o.user_id and course_id = o.course_id and source = 'payment';
    else
      update public.books set stock = stock + 1 where title = o.item;
    end if;
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.admin_approve_order(p_order text) returns jsonb
language sql security definer set search_path = public as $$
  select public.admin_set_order_status(p_order, 'success');
$$;

revoke all on function public.admin_set_order_status(text, text) from public, anon;
revoke all on function public.admin_approve_order(text) from public, anon;
grant execute on function public.admin_set_order_status(text, text) to authenticated;
grant execute on function public.admin_approve_order(text) to authenticated;
