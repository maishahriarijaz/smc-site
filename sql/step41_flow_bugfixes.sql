-- ============================================================
-- Step 41: Flow Bugfixes (#1 COD, #3 Book Intent Auth,
--          #4 Payment Order Details, #5 Student Book Orders,
--          #7 Bidirectional Class Sync & Normalized Matching)
-- Idempotent / safe to re-run.
-- ============================================================

-- #1: Allow COD book orders to be confirmed/shipped before payment,
--     and mark payment_status = 'paid' automatically upon delivery.
create or replace function public.admin_update_book_order(
  p_id text, p_status text default null, p_courier text default null, p_tracking text default null,
  p_note text default null, p_pay_verified boolean default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare o public.book_orders; it jsonb; b public.books; q int; active boolean; was_active boolean;
begin
  if not public.is_admin() then
    return jsonb_build_object('ok', false, 'error', 'not_admin', 'msg', 'অনুমতি নেই'); end if;
  select * into o from public.book_orders where id = p_id for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found', 'msg', 'অর্ডার পাওয়া যায়নি'); end if;
  if p_status is not null and p_status not in ('pending','confirmed','shipped','delivered','cancelled') then
    return jsonb_build_object('ok', false, 'error', 'bad_status', 'msg', 'স্ট্যাটাস সঠিক নয়'); end if;

  -- Non-COD book orders require payment_status = 'paid' before confirmation/shipping
  if p_status is not null and p_status in ('confirmed','shipped','delivered')
     and o.method <> 'COD' and o.payment_status <> 'paid' then
    return jsonb_build_object('ok', false, 'error', 'payment_not_completed',
      'msg', 'পেমেন্ট সম্পন্ন না হওয়া পর্যন্ত অর্ডার কনফার্ম করা যাবে না');
  end if;

  if p_status is not null and p_status <> o.status then
    active := p_status in ('confirmed','shipped','delivered');
    was_active := o.stock_applied;
    if active and not was_active then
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
    if p_status = 'delivered' and o.method = 'COD' then
      update public.book_orders
        set pay_verified = true, payment_status = 'paid',
            paid_at = coalesce(paid_at, now()), paid_by = coalesce(paid_by, auth.uid())
        where id = p_id;
    end if;
  end if;

  update public.book_orders set
    courier = case when p_courier is null then courier else nullif(trim(p_courier), '') end,
    tracking = case when p_tracking is null then tracking else nullif(trim(p_tracking), '') end,
    admin_note = case when p_note is null then admin_note else nullif(left(p_note, 500), '') end,
    updated_at = now()
    where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- #3: Require phone or matching signed-in profile phone for book-order payment intents
drop function if exists public.gw_create_intent(text, text, text);
create or replace function public.gw_create_intent(
  p_kind text, p_order_id text, p_return_url text, p_phone text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_amount numeric; v_ref text; v_uid uuid := auth.uid(); v_oid text := upper(trim(p_order_id));
        v_ph text := nullif(trim(coalesce(p_phone, '')), '');
begin
  if not public.gw_origin_allowed(p_return_url) then
    return jsonb_build_object('ok', false, 'error', 'bad_return_url'); end if;
  if p_kind = 'course' then
    select amount::numeric into v_amount from public.orders
      where id = v_oid and type = 'course' and status = 'pending'
        and user_id is not distinct from v_uid;
  elsif p_kind = 'book' then
    select bo.total::numeric into v_amount from public.book_orders bo
      where bo.id = v_oid and bo.status = 'pending'
        and (
          (v_ph is not null and bo.phone = v_ph)
          or (v_uid is not null and exists (
                select 1 from public.profiles pr where pr.id = v_uid and pr.phone = bo.phone
             ))
        );
  else
    return jsonb_build_object('ok', false, 'error', 'bad_kind');
  end if;
  if v_amount is null or v_amount <= 0 then
    return jsonb_build_object('ok', false, 'error', 'order_not_found'); end if;
  perform pg_advisory_xact_lock(hashtext(p_kind || ':' || v_oid));
  if exists (select 1 from public.gw_intents i
             where i.order_id = v_oid and i.status in ('open','pending')
               and i.expires_at > now()) then
    select i.ref, i.amount into v_ref, v_amount from public.gw_intents i
      where i.order_id = v_oid and i.status in ('open','pending')
        and i.expires_at > now() order by i.created_at desc limit 1;
    return jsonb_build_object('ok', true, 'ref', v_ref, 'amount', v_amount, 'existing', true);
  end if;
  v_ref := 'AM' || upper(substr(md5(random()::text || clock_timestamp()::text || coalesce(v_uid::text, '') || v_oid), 1, 10));
  insert into public.gw_intents (ref, kind, order_id, amount, return_url)
    values (v_ref, p_kind, v_oid, v_amount, p_return_url);
  return jsonb_build_object('ok', true, 'ref', v_ref, 'amount', v_amount);
end $$;

revoke all on function public.gw_create_intent(text, text, text, text) from public;
grant execute on function public.gw_create_intent(text, text, text, text) to anon, authenticated;

-- #4: Include student_name, phone, and item directly in gw_admin_payments
create or replace function public.gw_admin_payments(p_limit int default 200, p_status text default null)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('ok', public.is_admin(), 'error', case when public.is_admin() then null else 'not_admin' end,
    'payments', case when public.is_admin() then coalesce((
      select jsonb_agg(jsonb_build_object(
                'id', p.id, 'ref', p.ref, 'kind', i.kind, 'order_id', i.order_id, 'intent_amount', i.amount,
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

-- #5: Include student's book_orders (matched by phone) inside get_my_dashboard().orders
create or replace function public.get_my_dashboard() returns jsonb
language sql stable security definer set search_path = public as $$
with me as (select * from public.profiles where id = auth.uid()),
own as (select c.* from public.enrollments e join public.courses c on c.id = e.course_id
        where e.user_id = auth.uid() and c.status = 'published')
select jsonb_build_object(
  'profile', (select jsonb_build_object('id', id, 'name', name, 'phone', phone, 'email', email, 'cls', cls,
                'school', school, 'division', division, 'dist', dist, 'streak', streak, 'notif', notif,
                'role', role, 'created_at', created_at) from me),
  'courses', coalesce((select jsonb_agg(jsonb_build_object(
      'id', o.id, 'title', o.title, 'short_title', coalesce(o.short_title, o.title), 'theme', o.theme,
      'thumbnail', o.thumbnail, 'batch', (select name from public.batches where id = o.batch_id),
      'total', (select count(*) from public.lectures l join public.chapters ch on ch.id = l.chapter_id
                join public.subjects s on s.id = ch.subject_id where s.course_id = o.id and l.status = 'published'),
      'done',  (select count(*) from public.lecture_progress lp join public.lectures l on l.id = lp.lecture_id
                join public.chapters ch on ch.id = l.chapter_id join public.subjects s on s.id = ch.subject_id
                where s.course_id = o.id and lp.user_id = auth.uid() and lp.done and l.status = 'published'),
      'mentors', (select coalesce(jsonb_agg(t.name order by t.sort, t.name), '[]'::jsonb)
                  from public.course_teachers ct join public.teachers t on t.id = ct.teacher_id
                  where ct.course_id = o.id and t.active),
      'my_review', (select jsonb_build_object('rating', r.rating, 'body', r.body, 'status', r.status)
                    from public.reviews r where r.course_id = o.id and r.user_id = auth.uid())
    ) order by o.sort) from own o), '[]'::jsonb),
  'routine', coalesce((select jsonb_agg(jsonb_build_object('day', r.day_idx, 'time', r.time_label,
      'subject', r.subject, 'kind', r.kind, 'teacher', r.teacher, 'live_url', r.live_url, 'course_id', r.course_id)
      order by r.day_idx, r.sort)
    from public.routine_items r where r.course_id is null or r.course_id in (select id from own)), '[]'::jsonb),
  'banners', coalesce((select jsonb_agg(jsonb_build_object('title', b.title, 'body', b.body,
      'link_label', b.link_label, 'link_url', b.link_url) order by b.sort, b.created_at)
    from public.dashboard_banners b
    where b.active and (b.batch_id is null or b.batch_id = any (public.my_batch_ids()))), '[]'::jsonb),
  'announcements', coalesce((select jsonb_agg(x) from (
      select jsonb_build_object('id', a.id, 'text', a.text, 'course_id', a.course_id, 'pinned', a.pinned,
             'created_at', a.publish_at) as x
      from public.announcements a
      where a.publish_at <= now()
        and ((a.course_id is null and a.batch_id is null)
         or (a.course_id is not null and a.course_id in (select id from own))
         or (a.batch_id is not null and a.batch_id = any (public.my_batch_ids())))
      order by a.pinned desc, a.publish_at desc limit 30) s), '[]'::jsonb),
  'exams', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'title', e.title, 'kind', e.kind,
      'course_id', e.course_id, 'questions', e.questions, 'mins', e.mins, 'marks', e.marks, 'exam_url', e.exam_url)
      order by e.title)
    from public.exams e where e.status = 'live'
      and (e.kind = 'public' or e.course_id in (select id from own))), '[]'::jsonb),
  'results', coalesce((select jsonb_agg(jsonb_build_object('title', x.title, 'score', x.score, 'total', x.total,
      'taken_at', x.taken_at) order by x.taken_at desc)
    from (select * from public.exam_results where user_id = auth.uid() order by taken_at desc limit 50) x), '[]'::jsonb),
  'orders', coalesce((
    select jsonb_agg(row_obj order by created_at desc) from (
      select o.created_at, jsonb_build_object('id', o.id, 'type', o.type, 'item', o.item,
        'amount', o.amount, 'method', o.method, 'status', o.status, 'payment_status', o.payment_status,
        'created_at', o.created_at) as row_obj
      from public.orders o where o.user_id = auth.uid()
      union all
      select bo.created_at, jsonb_build_object('id', bo.id, 'type', 'book',
        'item', 'বই অর্ডার (' || coalesce(jsonb_array_length(bo.items), 0)::text || 'টি)',
        'amount', bo.total, 'method', bo.method,
        'status', case when bo.status in ('confirmed','shipped','delivered') then 'success'
                       when bo.status = 'cancelled' then 'failed' else 'pending' end,
        'payment_status', bo.payment_status,
        'created_at', bo.created_at) as row_obj
      from public.book_orders bo
      where nullif(btrim(coalesce((select phone from me), '')), '') is not null
        and bo.phone = (select phone from me)
    ) combined
  ), '[]'::jsonb)
)
where auth.uid() is not null;
$$;

-- #7: Bidirectional sync mcq_classes -> batches + whitespace-normalized class matching
create or replace function public.sync_mcq_class_to_batch()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_name text := btrim(coalesce(new.name, ''));
begin
  if length(v_name) between 1 and 80 and not exists (
    select 1 from public.batches b where lower(btrim(b.name)) = lower(v_name)
  ) then
    insert into public.batches (id, name, sort, active)
    values ('mcq-' || substr(md5(lower(v_name)), 1, 10), v_name, coalesce(new.sort, 100), true)
    on conflict (id) do nothing;
  end if;
  return new;
end $$;

drop trigger if exists trg_mcq_classes_sync_batch on public.mcq_classes;
create trigger trg_mcq_classes_sync_batch
  after insert or update of name on public.mcq_classes
  for each row execute function public.sync_mcq_class_to_batch();

create or replace function public.get_mcq_catalog() returns jsonb
language sql stable security definer set search_path = public as $$
  with me as (
    select nullif(regexp_replace(btrim(coalesce(cls, '')), '\s+', ' ', 'g'), '') as cls
    from public.profiles
    where id = auth.uid()
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', e.id, 'title', e.title, 'class_name', e.class_name, 'subject', e.subject, 'topic', e.topic,
    'exam_type', e.exam_type, 'duration_min', e.duration_min, 'max_attempts', e.max_attempts, 'neg_mark', e.neg_mark,
    'starts_at', e.starts_at, 'ends_at', e.ends_at, 'pre_minutes', e.pre_minutes, 'live_state', e.live_state,
    'questions', (select count(*) from mcq_questions q where q.exam_id = e.id),
    'my_attempts', (select count(*) from mcq_attempts a where a.exam_id = e.id and a.user_id = auth.uid()),
    'student_class', (select cls from me),
    'server_now', now())
    order by e.starts_at nulls last, e.title), '[]'::jsonb)
  from mcq_exams e
  where e.published and auth.uid() is not null
    and (e.ends_at is null or e.ends_at > now() - interval '30 days')
    and (
      (select cls from me) is null
      or nullif(btrim(coalesce(e.class_name, '')), '') is null
      or lower(regexp_replace(btrim(e.class_name), '\s+', ' ', 'g')) = lower((select cls from me))
    );
$$;

revoke all on function public.get_mcq_catalog() from public, anon;
grant execute on function public.get_mcq_catalog() to authenticated;
