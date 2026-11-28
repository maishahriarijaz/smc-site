-- Step 12: a student places a course order on the server. The order is created as 'pending';
-- an admin approves it later (step10 admin_approve_order), which grants the enrollment.
-- Run once after step7 and step10 (safe to re-run).
-- create_course_order(p_course, p_method, p_phone, p_code) returns {ok, id, amount, existing?} or {ok:false, msg}.
--   * the amount is computed here (course price minus a valid coupon); the browser's number is never trusted
--   * an already pending order for the same course is returned again (existing = true), no duplicate is made
--   * at most 5 pending orders per student
--   * a valid coupon is redeemed when the order is created
create or replace function public.create_course_order(p_course text, p_method text, p_phone text, p_code text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); c public.courses; ex public.orders; pr public.profiles;
        disc int := 0; v jsonb; oid text; code text := upper(trim(coalesce(p_code, '')));
begin
  if uid is null then return jsonb_build_object('ok', false, 'msg', 'আগে লগইন করুন'); end if;
  perform pg_advisory_xact_lock(hashtext(uid::text || coalesce(p_course, '')));
  select * into c from public.courses where id = p_course and status = 'published';
  if not found then return jsonb_build_object('ok', false, 'msg', 'কোর্সটি পাওয়া যায়নি'); end if;
  if exists (select 1 from public.enrollments where user_id = uid and course_id = c.id) then
    return jsonb_build_object('ok', false, 'msg', 'এই কোর্সটি আগেই কেনা আছে'); end if;
  select * into ex from public.orders
    where user_id = uid and course_id = c.id and type = 'course' and status = 'pending'
    order by created_at desc limit 1;
  if found then return jsonb_build_object('ok', true, 'id', ex.id, 'amount', ex.amount, 'existing', true); end if;
  if (select count(*) from public.orders where user_id = uid and status = 'pending') >= 5 then
    return jsonb_build_object('ok', false, 'msg', 'অনেকগুলো অর্ডার অনুমোদনের অপেক্ষায় আছে'); end if;
  if p_method is null or p_method not in ('bKash', 'Nagad', 'Rocket', 'Card') then
    return jsonb_build_object('ok', false, 'msg', 'পেমেন্ট মাধ্যম সঠিক নয়'); end if;
  if coalesce(p_phone, '') !~ '^01[3-9][0-9]{8}$' then
    return jsonb_build_object('ok', false, 'msg', 'পেমেন্ট নম্বর সঠিক নয়'); end if;
  if code <> '' then
    v := public.validate_coupon(code, c.price);
    if coalesce((v->>'ok')::boolean, false) then disc := coalesce((v->>'discount')::int, 0);
    else return v; end if;
  end if;
  select * into pr from public.profiles where id = uid;
  oid := 'TRX' || upper(substr(md5(random()::text || clock_timestamp()::text || uid::text), 1, 9));
  insert into public.orders(id, user_id, type, item, course_id, amount, method, status, student_name, phone)
    values (oid, uid, 'course', c.title, c.id, greatest(c.price - disc, 0), p_method, 'pending', pr.name, p_phone);
  if disc > 0 then perform public.redeem_coupon(code); end if;
  return jsonb_build_object('ok', true, 'id', oid, 'amount', greatest(c.price - disc, 0));
end $$;

revoke all on function public.create_course_order(text, text, text, text) from public, anon;
grant execute on function public.create_course_order(text, text, text, text) to authenticated;
