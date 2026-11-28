-- ============================================================
-- Tests for Step 39: Payment Verification vs Order Confirmation
-- Run inside a transaction on a staging/scratch DB (never production).
-- ============================================================
begin;

do $$
declare
  v_admin uuid := '11111111-1111-1111-1111-111111111111';
  v_stud  uuid := '22222222-2222-2222-2222-222222222222';
  v_cid   text := 'test-course-39';
  v_oid   text;
  v_ref   text;
  v_pid   uuid;
  v_res   jsonb;
  v_ost   text;
  v_pst   text;
  v_enr   int;
  v_blocked boolean := false;
begin
  -- Setup stub users, course, and 100% coupon
  insert into auth.users(id, email, raw_app_meta_data) values (v_admin, 'admin39@test.local', '{"provider":"google"}'), (v_stud, 'stud39@test.local', '{"provider":"google"}')
    on conflict (id) do nothing;
  insert into public.profiles(id, name, phone, cls, division, dist, role, onboarded_at)
    values (v_admin, 'Admin 39', '01700000001', 'Class 10', 'Dhaka', 'Dhaka', 'admin', now()),
           (v_stud,  'Student 39', '01700000002', 'Class 10', 'Dhaka', 'Dhaka', 'student', now())
    on conflict (id) do update set role = excluded.role, name = excluded.name, phone = excluded.phone,
      cls = excluded.cls, division = excluded.division, dist = excluded.dist, onboarded_at = now();

  insert into public.courses(id, title, price, status)
    values (v_cid, 'Test Course 39', 1000, 'published')
    on conflict (id) do update set price = 1000, status = 'published';

  insert into public.coupons(code, percent, flat, active, max_uses, per_user)
    values ('FREE39', 100, null, true, 10, 5)
    on conflict (code) do update set percent = 100, active = true;

  -- Create unpaid course order
  v_oid := 'TRX39TEST01';
  insert into public.orders(id, user_id, type, item, course_id, amount, method, status, payment_status, student_name, phone)
    values (v_oid, v_stud, 'course', 'Test Course 39', v_cid, 1000, 'bKash', 'pending', 'unpaid', 'Student 39', '01700000002');

  -- (b) Confirm fails when unpaid
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  v_res := public.admin_set_order_status(v_oid, 'success');
  assert (v_res->>'ok')::boolean = false and v_res->>'error' = 'payment_not_completed',
    'Expected confirm to fail with payment_not_completed, got: ' || v_res::text;

  -- (d) Student cannot set payment_status directly
  perform set_config('request.jwt.claim.sub', v_stud::text, true);
  begin
    set local role authenticated;   -- a real API caller, not the superuser running this test
    update public.orders set payment_status = 'paid' where id = v_oid;
    v_blocked := false;
  exception when others then
    v_blocked := true;
  end;
  reset role;
  assert v_blocked, 'Student direct update to payment_status must fail';

  -- Student submits payment via gateway
  v_ref := 'AM39TEST01';
  insert into public.gw_intents(ref, kind, order_id, amount, return_url, status)
    values (v_ref, 'course', v_oid, 1000, 'https://example.com/#pay', 'open');
  v_res := public.gw_submit_payment(jsonb_build_object(
    'ref', v_ref, 'method', 'bKash', 'trx', 'TRX39ABC12', 'amount', '1000', 'return_url', 'https://example.com/#pay'
  ));
  assert (v_res->>'ok')::boolean = true, 'gw_submit_payment failed: ' || v_res::text;
  select payment_status into v_pst from public.orders where id = v_oid;
  assert v_pst = 'submitted', 'Expected payment_status=submitted after gw_submit_payment, got: ' || v_pst;

  select id into v_pid from public.gw_payments where ref = v_ref limit 1;

  -- (a) Admin verifies payment -> order must remain pending, NO enrollment yet
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  v_res := public.gw_admin_set_payment(v_pid, 'verified');
  assert (v_res->>'ok')::boolean = true, 'gw_admin_set_payment failed: ' || v_res::text;

  select status, payment_status into v_ost, v_pst from public.orders where id = v_oid;
  select count(*) into v_enr from public.enrollments where user_id = v_stud and course_id = v_cid;
  assert v_pst = 'paid', 'Expected payment_status=paid after verify, got: ' || v_pst;
  assert v_ost = 'pending', 'Expected order status to stay pending after payment verify, got: ' || v_ost;
  assert v_enr = 0, 'Expected 0 enrollments after payment verify';

  -- (e) Double verify is idempotent
  v_res := public.gw_admin_set_payment(v_pid, 'verified');
  assert (v_res->>'ok')::boolean = true, 'Second verify must be idempotent: ' || v_res::text;
  select status, payment_status into v_ost, v_pst from public.orders where id = v_oid;
  assert v_pst = 'paid' and v_ost = 'pending', 'Double verify changed unexpected fields';

  -- (c) Confirm works when paid and creates enrollment
  v_res := public.admin_set_order_status(v_oid, 'success');
  assert (v_res->>'ok')::boolean = true, 'Confirm should succeed when paid: ' || v_res::text;
  select status into v_ost from public.orders where id = v_oid;
  select count(*) into v_enr from public.enrollments where user_id = v_stud and course_id = v_cid;
  assert v_ost = 'success' and v_enr = 1, 'Expected order=success and 1 enrollment';

  -- Un-verifying payment on confirmed order must fail
  v_res := public.gw_admin_set_payment(v_pid, 'rejected');
  assert (v_res->>'ok')::boolean = false and v_res->>'error' = 'order_already_confirmed',
    'Expected order_already_confirmed when un-verifying confirmed order: ' || v_res::text;

  -- (f) Free 100% coupon order works without gateway
  delete from public.enrollments where user_id = v_stud and course_id = v_cid;
  perform set_config('request.jwt.claim.sub', v_stud::text, true);
  v_res := public.create_course_order(v_cid, 'bKash', '01700000002', 'FREE39');
  assert (v_res->>'ok')::boolean = true and (v_res->>'free')::boolean = true,
    'Free coupon order failed: ' || v_res::text;
  select status, payment_status into v_ost, v_pst from public.orders where id = v_res->>'id';
  select count(*) into v_enr from public.enrollments where user_id = v_stud and course_id = v_cid;
  assert v_ost = 'success' and v_pst = 'paid' and v_enr = 1,
    'Free coupon order should be success + paid + enrolled';

  raise notice 'ALL STEP 39 TESTS PASSED';
end $$;

rollback;
