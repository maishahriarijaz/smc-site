-- ============================================================
-- Step 53: AUDIT & INTEGRITY HARDENING (safe, idempotent; run after step52)
-- ============================================================
-- Closes real security, integrity, and performance gaps found in codebase audit:
--  1. CRITICAL — log_exam_warning() had no deadline check (and no onboarding/blocked check).
--     A student could inject late answers via log_exam_warning() past mcq_deadline() and even
--     auto-grade them on the 3rd warning. Now refuses late answers past deadline + 3s grace,
--     immediately settles the expired attempt from a.draft only, and caps seconds to duration_min * 60.
--  2. Consistent 65,536-byte payload cap across save_exam_progress / submit_exam / log_exam_warning
--     (accommodates up to 1,000 UUID-keyed questions ~43 KB while rejecting oversized payloads).
--  3. Enforce student_flags.blocked everywhere (not just start_exam): new internal helper
--     is_student_blocked(), enforced in get_my_curriculum, get_my_dashboard, create_course_order,
--     get_mcq_catalog, save_exam_progress, submit_exam, and log_exam_warning. Admins are never blocked.
--  4. Payment integrity:
--     * gw_admin_set_payment() now refuses to verify a payment on an already-cancelled order ('order_closed').
--     * create_course_order__core() now deletes only ONE coupon_uses row (limit 1) when refunding a
--       superseded pending order's coupon, and cancels open gw_intents on that superseded order.
--     * _create_book_order_core() stores NULL for trx_id on COD / pending-payment orders instead of
--       storing unvalidated p_trx input.
--  5. Order abuse guards (step52 refinement):
--     * create_book_order() validates input fields BEFORE burning per-phone / global quota (per-IP
--       guard still protects against invalid-request floods), eliminating trivial typo lockout and
--       garbage-payload global DoS.
--     * track_book_order() runs the same probabilistic cleanup of abuse_log so tracking floods
--       cannot grow abuse_log unbounded.
--  6. Restore step33's transaction-local set_config('smc.onb', '', true) reset in complete_onboarding()
--     (accidentally dropped when step45 redefined complete_onboarding).
--  7. Performance indexes: abuse_log(at), partial index on pending book_orders, partial index on
--     open mcq_attempts, and composite index on coupon_uses(code, user_id).
-- ============================================================

-- ---------- 7. Performance & cleanup indexes ----------
create index if not exists abuse_log_at_idx on public.abuse_log (at);
create index if not exists book_orders_pending_idx on public.book_orders (id) where status = 'pending';
create index if not exists mcq_attempts_open_idx on public.mcq_attempts (exam_id, user_id) where submitted_at is null;
create index if not exists coupon_uses_code_user_idx on public.coupon_uses (code, user_id);

-- ---------- 3a. Internal blocked-student helper ----------
create or replace function public.is_student_blocked(p_uid uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = public as $$
  select p_uid is not null
     and not exists (select 1 from public.profiles pr where pr.id = p_uid and pr.role = 'admin')
     and exists (select 1 from public.student_flags sf where sf.user_id = p_uid and sf.blocked);
$$;
revoke all on function public.is_student_blocked(uuid) from public, anon, authenticated;

-- ---------- 3b. Enforce blocked status on curriculum, course orders, and dashboard ----------
create or replace function public.get_my_curriculum(p_course text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_onboarded() then raise exception 'profile_incomplete' using errcode = 'P0001'; end if;
  if public.is_student_blocked() then raise exception 'account_blocked' using errcode = '42501'; end if;
  return public.get_my_curriculum__core(p_course);
end $$;
revoke all on function public.get_my_curriculum(text) from public, anon;
grant execute on function public.get_my_curriculum(text) to authenticated;

create or replace function public.create_course_order(p_course text, p_method text, p_phone text, p_code text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.is_onboarded() then
    return jsonb_build_object('ok', false, 'msg', 'প্রোফাইল সম্পূর্ণ করার পর কোর্স কিনতে পারবেন');
  end if;
  if public.is_student_blocked() then
    return jsonb_build_object('ok', false, 'code', 'blocked', 'msg', 'অ্যাকাউন্ট ব্লক করা আছে');
  end if;
  return public.create_course_order__core(p_course, p_method, p_phone, p_code);
end $$;
revoke all on function public.create_course_order(text, text, text, text) from public, anon;
grant execute on function public.create_course_order(text, text, text, text) to authenticated;

create or replace function public.get_my_dashboard()
returns jsonb language sql stable security definer set search_path = public as $$
with me as (select * from public.profiles where id = auth.uid()),
blk as (select public.is_student_blocked() as is_blocked),
own as (select c.* from public.enrollments e join public.courses c on c.id = e.course_id
        where e.user_id = auth.uid() and c.status = 'published'
          and not (select is_blocked from blk))
select jsonb_build_object(
  'profile', (select jsonb_build_object('id', id, 'name', name, 'phone', phone, 'email', email, 'cls', cls,
                'school', school, 'division', division, 'dist', dist, 'streak', streak, 'notif', notif,
                'role', role, 'blocked', (select is_blocked from blk), 'created_at', created_at) from me),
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
    from public.routine_items r
    where not (select is_blocked from blk)
      and (r.course_id is null or r.course_id in (select id from own))), '[]'::jsonb),
  'banners', coalesce((select jsonb_agg(jsonb_build_object('title', b.title, 'body', b.body,
      'link_label', b.link_label, 'link_url', b.link_url) order by b.sort, b.created_at)
    from public.dashboard_banners b
    where not (select is_blocked from blk) and b.active
      and (b.batch_id is null or b.batch_id = any (public.my_batch_ids()))), '[]'::jsonb),
  'announcements', coalesce((select jsonb_agg(x) from (
      select jsonb_build_object('id', a.id, 'text', a.text, 'course_id', a.course_id, 'pinned', a.pinned,
             'created_at', a.publish_at) as x
      from public.announcements a
      where not (select is_blocked from blk) and a.publish_at <= now()
        and ((a.course_id is null and a.batch_id is null)
         or (a.course_id is not null and a.course_id in (select id from own))
         or (a.batch_id is not null and a.batch_id = any (public.my_batch_ids())))
      order by a.pinned desc, a.publish_at desc limit 30) s), '[]'::jsonb),
  'exams', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'title', e.title, 'kind', e.kind,
      'course_id', e.course_id, 'questions', e.questions, 'mins', e.mins, 'marks', e.marks, 'exam_url', e.exam_url)
      order by e.title)
    from public.exams e
    where not (select is_blocked from blk) and e.status = 'live'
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
        and (bo.user_id = auth.uid() or (bo.user_id is null and bo.phone = (select phone from me)))
    ) combined
  ), '[]'::jsonb)
)
where auth.uid() is not null;
$$;
revoke all on function public.get_my_dashboard() from public, anon;
grant execute on function public.get_my_dashboard() to authenticated;

-- ---------- 1 + 2 + 3c. Exam engine: log_exam_warning deadline fix, blocked checks, 65 KB payload cap ----------
create or replace function public.save_exam_progress(p_attempt uuid, p_answers jsonb, p_version bigint default null::bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare a mcq_attempts; e mcq_exams; v_merged jsonb; v_next bigint;
begin
  if not public.is_onboarded() then
    return jsonb_build_object('ok', false, 'code', 'profile_incomplete');
  end if;
  if public.is_student_blocked() then
    return jsonb_build_object('ok', false, 'code', 'blocked');
  end if;
  select * into a from mcq_attempts where id = p_attempt and user_id = auth.uid() and submitted_at is null for update;
  if not found then return jsonb_build_object('ok', false, 'code', 'closed'); end if;
  select * into e from mcq_exams where id = a.exam_id;
  if (e.exam_type = 'live' and e.live_state = 'ended') or now() > public.mcq_deadline(e, a) then
    return jsonb_build_object('ok', false, 'code', 'ended');
  end if;
  if jsonb_typeof(p_answers) <> 'object' or octet_length(p_answers::text) > 65536 then
    return jsonb_build_object('ok', false, 'code', 'bad');
  end if;
  if p_version is not null and p_version <= coalesce(a.draft_version, 0) then
    return jsonb_build_object('ok', false, 'code', 'stale_draft', 'draft_version', coalesce(a.draft_version, 0));
  end if;
  v_merged := public.mcq_clean_answers(a.exam_id, p_answers) || public.mcq_clean_answers(a.exam_id, coalesce(a.draft, '{}'::jsonb));
  v_next := coalesce(p_version, coalesce(a.draft_version, 0) + 1);
  update mcq_attempts set draft = v_merged, draft_version = v_next where id = p_attempt;
  return jsonb_build_object('ok', true, 'draft_version', v_next);
end $$;
revoke all on function public.save_exam_progress(uuid, jsonb, bigint) from public, anon;
grant execute on function public.save_exam_progress(uuid, jsonb, bigint) to authenticated;

create or replace function public.submit_exam(p_attempt uuid, p_answers jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare a mcq_attempts; e mcq_exams; r record; s numeric; late boolean; v_final jsonb;
begin
  if not public.is_onboarded() then
    return jsonb_build_object('ok', false, 'code', 'profile_incomplete', 'msg', 'প্রোফাইল সম্পূর্ণ করার পর পরীক্ষা দিতে পারবেন');
  end if;
  if public.is_student_blocked() then
    return jsonb_build_object('ok', false, 'code', 'blocked', 'msg', 'অ্যাকাউন্ট ব্লক করা আছে');
  end if;
  if jsonb_typeof(p_answers) = 'object' and octet_length(p_answers::text) > 65536 then
    return jsonb_build_object('ok', false, 'code', 'bad', 'msg', 'উত্তরের তথ্য অতিরিক্ত বড়');
  end if;
  select * into a from mcq_attempts where id = p_attempt and user_id = auth.uid() and submitted_at is null for update;
  if not found then
    select * into a from mcq_attempts where id = p_attempt and user_id = auth.uid() and submitted_at is not null;
    if found then
      return jsonb_build_object('ok', true, 'already', true, 'score', a.score, 'correct', a.correct, 'wrong', a.wrong,
        'skipped', a.skipped, 'total', a.total, 'late', false);
    end if;
    return jsonb_build_object('ok', false, 'msg', 'চেষ্টা পাওয়া যায়নি');
  end if;
  select * into e from mcq_exams where id = a.exam_id;
  late := now() > public.mcq_deadline(e, a);
  if now() > public.mcq_deadline(e, a) + interval '3 seconds' then
    v_final := public.mcq_clean_answers(a.exam_id, coalesce(a.draft, '{}'::jsonb));
  else
    v_final := public.mcq_clean_answers(a.exam_id, case when jsonb_typeof(p_answers) = 'object' then p_answers else '{}'::jsonb end)
               || public.mcq_clean_answers(a.exam_id, coalesce(a.draft, '{}'::jsonb));
  end if;
  select * into r from public.mcq_grade(e.id, v_final);
  s := public.mcq_score(e, r.correct, r.wrong);
  update mcq_attempts set submitted_at = now(), answers = v_final,
    score = s, correct = r.correct, wrong = r.wrong, skipped = r.skipped, total = r.total,
    seconds = least(greatest(0, extract(epoch from now() - started_at)), e.duration_min * 60)::int
    where id = p_attempt;
  return jsonb_build_object('ok', true, 'score', s, 'correct', r.correct, 'wrong', r.wrong, 'skipped', r.skipped,
    'total', r.total, 'late', late);
end $$;
revoke all on function public.submit_exam(uuid, jsonb) from public, anon;
grant execute on function public.submit_exam(uuid, jsonb) to authenticated;

create or replace function public.log_exam_warning(p_attempt uuid, p_answers jsonb default null::jsonb, p_version bigint default null::bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare w int; a mcq_attempts; e mcq_exams; r record; s numeric; v_merged jsonb; v_next bigint; v_dl timestamptz;
begin
  if not public.is_onboarded() then
    return jsonb_build_object('ok', false, 'code', 'profile_incomplete');
  end if;
  if public.is_student_blocked() then
    return jsonb_build_object('ok', false, 'code', 'blocked');
  end if;
  select * into a from mcq_attempts where id = p_attempt and user_id = auth.uid() and submitted_at is null for update;
  if not found then return jsonb_build_object('ok', false, 'code', 'closed'); end if;
  select * into e from mcq_exams where id = a.exam_id;
  v_dl := public.mcq_deadline(e, a);

  -- Deadline guard: after deadline + 3s grace, NEVER accept new answers; settle strictly from saved draft
  if (e.exam_type = 'live' and e.live_state = 'ended') or now() > v_dl + interval '3 seconds' then
    v_merged := public.mcq_clean_answers(a.exam_id, coalesce(a.draft, '{}'::jsonb));
    select * into r from public.mcq_grade(e.id, v_merged);
    s := public.mcq_score(e, r.correct, r.wrong);
    update mcq_attempts set
      submitted_at = least(now(), v_dl), answers = v_merged,
      score = s, correct = r.correct, wrong = r.wrong, skipped = r.skipped, total = r.total,
      seconds = least(greatest(0, extract(epoch from least(now(), v_dl) - a.started_at)), e.duration_min * 60)::int,
      auto_closed = true
      where id = a.id and submitted_at is null;
    return jsonb_build_object('ok', false, 'code', 'ended', 'auto_submitted', true);
  end if;

  v_merged := public.mcq_clean_answers(a.exam_id, coalesce(a.draft, '{}'::jsonb));
  v_next := coalesce(a.draft_version, 0);
  if p_answers is not null and jsonb_typeof(p_answers) = 'object' and octet_length(p_answers::text) <= 65536 then
    if p_version is null or p_version > v_next then
      v_merged := public.mcq_clean_answers(a.exam_id, p_answers) || v_merged;
      v_next := coalesce(p_version, v_next + 1);
    end if;
  end if;

  w := coalesce(a.warns, 0) + 1;
  update mcq_attempts set warns = w, flagged = (w >= 3), draft = v_merged, draft_version = v_next
    where id = a.id;

  if w >= 3 then
    select * into r from public.mcq_grade(e.id, v_merged);
    s := public.mcq_score(e, r.correct, r.wrong);
    update mcq_attempts set
      submitted_at = now(), answers = v_merged,
      score = s, correct = r.correct, wrong = r.wrong, skipped = r.skipped, total = r.total,
      seconds = least(greatest(0, extract(epoch from now() - a.started_at)), e.duration_min * 60)::int,
      auto_closed = true
      where id = a.id and submitted_at is null;
  end if;
  return jsonb_build_object('ok', true, 'warns', w, 'auto_submitted', (w >= 3), 'draft_version', v_next);
end $$;
revoke all on function public.log_exam_warning(uuid, jsonb, bigint) from public, anon;
grant execute on function public.log_exam_warning(uuid, jsonb, bigint) to authenticated;

create or replace function public.get_mcq_catalog()
returns jsonb language plpgsql volatile security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.is_onboarded() or public.is_student_blocked() then
    return '[]'::jsonb;
  end if;
  perform public.mcq_finalize_stale(x.exam_id)
    from (select distinct a.exam_id from public.mcq_attempts a where a.user_id = auth.uid() and a.submitted_at is null) x;
  return (
select coalesce(jsonb_agg(jsonb_build_object(
    'id', e.id, 'title', e.title, 'audience', e.audience, 'course_id', e.course_id, 'course_title', c.title,
    'class_name', e.class_name, 'subject', e.subject, 'topic', e.topic,
    'exam_type', 'scheduled', 'duration_min', e.duration_min, 'max_attempts', e.max_attempts, 'neg_mark', e.neg_mark,
    'starts_at', e.starts_at, 'ends_at', e.ends_at, 'pre_minutes', e.pre_minutes, 'live_state', 'idle',
    'state', st.state,
    'seconds_to_start', case when st.state = 'upcoming' then ceil(extract(epoch from e.starts_at - now()))::int end,
    'seconds_to_end',   case when st.state = 'open'     then floor(extract(epoch from e.ends_at - now()))::int end,
    'questions', (select count(*) from public.mcq_questions q where q.exam_id = e.id),
    'my_attempts', cnt.n,
    'in_progress', oa.id,
    'my_last', case when la.id is null then null else jsonb_build_object(
        'attempt', la.id, 'score', la.score, 'correct', la.correct, 'wrong', la.wrong,
        'skipped', la.skipped, 'total', la.total, 'submitted_at', la.submitted_at) end,
    'can_start', st.state = 'open' and (oa.id is not null or cnt.n < e.max_attempts),
    'student_class', (select nullif(regexp_replace(btrim(coalesce(pr.cls, '')), '\s+', ' ', 'g'), '')
                      from public.profiles pr where pr.id = auth.uid()),
    'server_now', now())
    order by st.rank,
             case when st.rank < 2 then e.starts_at end asc,
             case when st.rank = 2 then e.ends_at end desc,
             e.title), '[]'::jsonb)
  from public.mcq_exams e
  left join public.courses c on c.id = e.course_id
  cross join lateral (select
      case when now() < e.starts_at then 'upcoming' when now() < e.ends_at then 'open' else 'finished' end as state,
      case when now() < e.starts_at then 1 when now() < e.ends_at then 0 else 2 end as rank) st
  cross join lateral (select count(*) as n from public.mcq_attempts a
                      where a.exam_id = e.id and a.user_id = auth.uid()) cnt
  left join lateral (select a.id from public.mcq_attempts a
                     where a.exam_id = e.id and a.user_id = auth.uid() and a.submitted_at is null
                       and now() <= public.mcq_deadline(e, a) + interval '30 seconds'
                     order by a.started_at desc limit 1) oa on true
  left join lateral (select a.id, a.score, a.correct, a.wrong, a.skipped, a.total, a.submitted_at
                     from public.mcq_attempts a
                     where a.exam_id = e.id and a.user_id = auth.uid() and a.submitted_at is not null
                     order by a.submitted_at desc limit 1) la on true
  where e.published
    and e.starts_at is not null and e.ends_at is not null
    and public.mcq_exam_access(e, auth.uid())
    and (e.ends_at > now() - interval '30 days'
         or exists (select 1 from public.mcq_attempts a
                    where a.exam_id = e.id and a.user_id = auth.uid() and a.submitted_at is not null))
  );
end $$;
revoke all on function public.get_mcq_catalog() from public, anon;
grant execute on function public.get_mcq_catalog() to authenticated;

-- ---------- 4. Payment integrity fixes ----------
create or replace function public.gw_admin_set_payment(p_id uuid, p_status text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare p public.gw_payments; i public.gw_intents; ov boolean;
        v_ost text;
        v_oamt numeric;
begin
  if not public.is_admin() then return jsonb_build_object('ok', false, 'error', 'not_admin'); end if;
  if p_status not in ('pending','verified','rejected') then
    return jsonb_build_object('ok', false, 'error', 'bad_status'); end if;

  select * into p from public.gw_payments where id = p_id for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;

  select * into i from public.gw_intents where ref = p.ref for update;
  select exists (select 1 from public.gw_payments v
                  where v.ref = p.ref and v.status = 'verified' and v.id <> p_id) into ov;

  -- Refuse to verify money on a cancelled/dead order OR when the order amount changed
  if p_status = 'verified' then
    if i.kind = 'course' then
      select o.status, o.amount::numeric into v_ost, v_oamt from public.orders o where o.id = i.order_id;
      if v_ost is null or v_ost = 'failed' then
        return jsonb_build_object('ok', false, 'error', 'order_closed',
          'msg', 'অর্ডারটি বাতিল করা হয়েছে — পেমেন্ট ভেরিফাই করা যাবে না');
      end if;
    else
      select b.status, b.total::numeric into v_ost, v_oamt from public.book_orders b where b.id = i.order_id;
      if v_ost is null or v_ost = 'cancelled' then
        return jsonb_build_object('ok', false, 'error', 'order_closed',
          'msg', 'অর্ডারটি বাতিল করা হয়েছে — পেমেন্ট ভেরিফাই করা যাবে না');
      end if;
    end if;
    if v_oamt is distinct from p.amount then
      return jsonb_build_object('ok', false, 'error', 'order_amount_changed',
        'msg', 'অর্ডারের পরিমাণ পরিবর্তিত হয়েছে — পেমেন্ট ভেরিফাই করা যাবে না। আগে পরিমাণ মিলিয়ে নিন');
    end if;
  end if;

  -- Refuse to un-verify a payment if the linked order is already confirmed
  if p.status = 'verified' and p_status <> 'verified' and not ov then
    if i.kind = 'course' then
      select status into v_ost from public.orders where id = i.order_id;
      if v_ost in ('success','shipped') then
        return jsonb_build_object('ok', false, 'error', 'order_already_confirmed',
          'msg', 'অর্ডারটি ইতিমধ্যে কনফার্মড — পেমেন্ট বাতিল করতে আগে অর্ডারটি বাতিল/পেন্ডিং করুন');
      end if;
    else
      select status into v_ost from public.book_orders where id = i.order_id;
      if v_ost in ('confirmed','shipped','delivered') then
        return jsonb_build_object('ok', false, 'error', 'order_already_confirmed',
          'msg', 'অর্ডারটি ইতিমধ্যে কনফার্মড — পেমেন্ট বাতিল করতে আগে অর্ডারটি বাতিল/পেন্ডিং করুন');
      end if;
    end if;
  end if;

  update public.gw_payments set
    status = p_status,
    verified_at = case when p_status = 'pending' then null else coalesce(verified_at, now()) end,
    verified_by = case when p_status = 'pending' then null else coalesce(verified_by, auth.uid()) end
    where id = p_id;

  if p_status = 'verified' then
    update public.gw_intents set status = 'paid' where ref = p.ref;
    if i.kind = 'course' then
      update public.orders
        set payment_status = 'paid',
            paid_at = coalesce(paid_at, now()),
            paid_by = coalesce(paid_by, auth.uid()),
            method = p.method
        where id = i.order_id;
    else
      update public.book_orders
        set payment_status = 'paid',
            paid_at = coalesce(paid_at, now()),
            paid_by = coalesce(paid_by, auth.uid()),
            pay_verified = true,
            method = p.method
        where id = i.order_id;
    end if;
  elsif p_status = 'rejected' then
    if not ov then
      update public.gw_intents set status = 'open' where ref = p.ref and status in ('pending','paid');
      if i.kind = 'course' then
        update public.orders
          set payment_status = 'unpaid', paid_at = null, paid_by = null
          where id = i.order_id;
      else
        update public.book_orders
          set payment_status = 'unpaid', paid_at = null, paid_by = null, pay_verified = false
          where id = i.order_id;
      end if;
    end if;
  else
    if not ov then
      update public.gw_intents set status = 'pending' where ref = p.ref and status in ('open','paid');
      if i.kind = 'course' then
        update public.orders
          set payment_status = 'submitted', paid_at = null, paid_by = null
          where id = i.order_id;
      else
        update public.book_orders
          set payment_status = 'submitted', paid_at = null, paid_by = null, pay_verified = false
          where id = i.order_id;
      end if;
    end if;
  end if;

  return jsonb_build_object('ok', true, 'order_id', i.order_id, 'kind', i.kind);
end $$;
revoke all on function public.gw_admin_set_payment(uuid, text) from public, anon;
grant execute on function public.gw_admin_set_payment(uuid, text) to authenticated;

create or replace function public.create_course_order__core(p_course text, p_method text, p_phone text, p_code text default null::text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); c public.courses; ex public.orders; has_ex boolean; pr public.profiles;
        disc int := 0; v jsonb; cv jsonb := null; oid text; code text := upper(trim(coalesce(p_code, '')));
        free boolean;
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
  has_ex := found;

  if code <> '' and not (has_ex and ex.coupon_code is not distinct from code) then
    v := public.validate_coupon(code, c.price);
    if coalesce((v->>'ok')::boolean, false) then disc := coalesce((v->>'discount')::int, 0);
    else cv := v; end if;
  end if;
  free := c.price > 0 and disc >= c.price;

  if has_ex and (not free or ex.payment_status <> 'unpaid') then
    return jsonb_build_object('ok', true, 'id', ex.id, 'amount', ex.amount, 'existing', true); end if;

  if free then
    if has_ex then
      update public.orders set status = 'failed' where id = ex.id;
      update public.gw_intents set status = 'cancelled' where order_id = ex.id and status in ('open','pending');
      if ex.coupon_code is not null and not ex.coupon_refunded then
        update public.coupons cp set used = greatest(cp.used - 1, 0) where cp.code = ex.coupon_code;
        delete from public.coupon_uses where id = (
          select cu.id from public.coupon_uses cu
          where cu.code = ex.coupon_code and cu.user_id is not distinct from uid
          order by cu.id desc limit 1);
        update public.orders set coupon_refunded = true where id = ex.id;
      end if;
    end if;
    select * into pr from public.profiles where id = uid;
    oid := 'TRX' || public.gw_rand_hex(9);
    insert into public.orders(id, user_id, type, item, course_id, amount, method, status, payment_status, paid_at, student_name, phone, coupon_code)
      values (oid, uid, 'course', c.title, c.id, 0, 'Coupon', 'success', 'paid', now(), pr.name,
              case when coalesce(p_phone, '') ~ '^01[3-9][0-9]{8}$' then p_phone else pr.phone end, code);
    perform public.redeem_coupon(code);
    insert into public.enrollments(user_id, course_id, source, granted_by)
      values (uid, c.id, 'payment', null) on conflict (user_id, course_id) do nothing;
    return jsonb_build_object('ok', true, 'id', oid, 'amount', 0, 'free', true, 'course', c.id);
  end if;

  if (select count(*) from public.orders where user_id = uid and status = 'pending') >= 5 then
    return jsonb_build_object('ok', false, 'msg', 'অনেকগুলো অর্ডার অনুমোদনের অপেক্ষায় আছে'); end if;
  if p_method is null or p_method not in ('bKash', 'Nagad', 'Rocket') then
    return jsonb_build_object('ok', false, 'msg', 'পেমেন্ট মাধ্যম সঠিক নয়'); end if;
  if coalesce(p_phone, '') !~ '^01[3-9][0-9]{8}$' then
    return jsonb_build_object('ok', false, 'msg', 'পেমেন্ট নম্বর সঠিক নয়'); end if;
  if cv is not null then return cv; end if;
  select * into pr from public.profiles where id = uid;
  oid := 'TRX' || public.gw_rand_hex(9);
  insert into public.orders(id, user_id, type, item, course_id, amount, method, status, payment_status, student_name, phone, coupon_code)
    values (oid, uid, 'course', c.title, c.id, greatest(c.price - disc, 0), p_method, 'pending', 'unpaid', pr.name, p_phone,
            case when disc > 0 then code else null end);
  if disc > 0 then perform public.redeem_coupon(code); end if;
  return jsonb_build_object('ok', true, 'id', oid, 'amount', greatest(c.price - disc, 0));
end $$;
revoke all on function public.create_course_order__core(text, text, text, text) from public, anon, authenticated;

-- ---------- 5. Book order abuse & hygiene fixes ----------
create or replace function public._create_book_order_core(
  p_name text, p_phone text, p_district text, p_address text, p_items jsonb, p_method text,
  p_trx text default null::text, p_sender text default null::text, p_note text default null::text, p_pending_payment boolean default false
) returns jsonb language plpgsql security definer set search_path = public as $$
declare it jsonb; b public.books; sub int := 0; ship int; oid text; q int; lines jsonb := '[]'::jsonb; reserved int;
        t text := null; s_num text := null;
        cfg jsonb; ship_in int; ship_out int;
begin
  if length(trim(coalesce(p_name,''))) < 2 or length(trim(coalesce(p_address,''))) < 8 or length(trim(coalesce(p_district,''))) < 2
    then return jsonb_build_object('ok', false, 'msg', 'নাম, জেলা ও ঠিকানা সঠিক নয়'); end if;
  if coalesce(p_phone,'') !~ '^01[3-9][0-9]{8}$' then return jsonb_build_object('ok', false, 'msg', 'মোবাইল নম্বর সঠিক নয়'); end if;
  if p_method not in ('COD','bKash','Nagad','Rocket','Binance') then return jsonb_build_object('ok', false, 'msg', 'পেমেন্ট মাধ্যম সঠিক নয়'); end if;
  if p_method <> 'COD' and not coalesce(p_pending_payment, false)
    and (coalesce(p_trx,'') !~ '^[A-Za-z0-9]{8,12}$' or coalesce(p_sender,'') !~ '^01[3-9][0-9]{8}$')
    then return jsonb_build_object('ok', false, 'msg', 'TrxID ও পেমেন্ট নম্বর দিন'); end if;

  if p_method <> 'COD' and not coalesce(p_pending_payment, false) then
    t := upper(p_trx);
    s_num := p_sender;
    if exists (select 1 from public.gw_payments g where lower(g.trx) = lower(t) and g.status <> 'rejected')
       or exists (select 1 from public.book_orders bo where upper(bo.trx_id) = t and bo.status <> 'cancelled')
      then return jsonb_build_object('ok', false, 'msg', 'এই TrxID আগে ব্যবহার করা হয়েছে'); end if;
  end if;

  if (select count(*) from public.book_orders where phone = p_phone and status = 'pending') >= 5
    then return jsonb_build_object('ok', false, 'msg', 'অনেকগুলো অর্ডার অপেক্ষায় আছে, আমরা শীঘ্রই কল করব'); end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 10
    then return jsonb_build_object('ok', false, 'msg', 'কার্ট খালি'); end if;

  select value into cfg from public.site_settings where key = 'pub.contact';
  ship_in  := case when jsonb_typeof(cfg->'shipInside')  = 'number' then greatest((cfg->>'shipInside')::int,  0) else 60  end;
  ship_out := case when jsonb_typeof(cfg->'shipOutside') = 'number' then greatest((cfg->>'shipOutside')::int, 0) else 120 end;

  perform 1 from public.books
    where status = 'pub' and id in (select e->>'id' from jsonb_array_elements(p_items) e)
    order by id for update;

  for it in select * from jsonb_array_elements(p_items) loop
    q := least(greatest(coalesce((it->>'qty')::int, 0), 0), 10);
    select * into b from public.books where id = it->>'id' and status = 'pub';
    if not found or q < 1 then return jsonb_build_object('ok', false, 'msg', 'একটি বই পাওয়া যায়নি'); end if;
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
  oid := 'BK' || public.gw_rand_hex(8);
  begin
    insert into public.book_orders(id,name,phone,district,address,items,subtotal,shipping,total,method,trx_id,sender,note,payment_status,user_id)
      values (oid, trim(p_name), p_phone, trim(p_district), trim(p_address), lines, sub, ship, sub + ship, p_method,
              t, s_num, left(p_note, 300),
              case when t is not null then 'submitted' else 'unpaid' end, auth.uid());
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'msg', 'এই TrxID আগে ব্যবহার করা হয়েছে');
  end;
  return jsonb_build_object('ok', true, 'id', oid, 'total', sub + ship);
end $$;
revoke all on function public._create_book_order_core(text,text,text,text,jsonb,text,text,text,text,boolean) from public, anon, authenticated;

create or replace function public.create_book_order(
  p_name text, p_phone text, p_district text, p_address text, p_items jsonb, p_method text,
  p_trx text default null, p_sender text default null, p_note text default null, p_pending_payment boolean default false
) returns jsonb language plpgsql security definer set search_path = public as $$
declare k text := public._client_key();
        is_adm boolean := coalesce(public.is_admin(), false);
begin
  if public.is_student_blocked() then
    return jsonb_build_object('ok', false, 'code', 'blocked', 'msg', 'অ্যাকাউন্ট ব্লক করা আছে');
  end if;
  -- Reject malformed input BEFORE consuming per-phone or global quota (still IP-throttle floods)
  if length(trim(coalesce(p_name,''))) < 2 or length(trim(coalesce(p_address,''))) < 8 or length(trim(coalesce(p_district,''))) < 2 then
    if not is_adm and k <> 'noip' and public._abuse_hit('book_bad_ip', k, 60, interval '10 minutes') then
      return jsonb_build_object('ok', false, 'msg', 'অনেকগুলো অর্ডারের চেষ্টা হয়েছে — কিছুক্ষণ পর আবার চেষ্টা করুন');
    end if;
    return jsonb_build_object('ok', false, 'msg', 'নাম, জেলা ও ঠিকানা সঠিক নয়');
  end if;
  if coalesce(p_phone,'') !~ '^01[3-9][0-9]{8}$' then
    if not is_adm and k <> 'noip' and public._abuse_hit('book_bad_ip', k, 60, interval '10 minutes') then
      return jsonb_build_object('ok', false, 'msg', 'অনেকগুলো অর্ডারের চেষ্টা হয়েছে — কিছুক্ষণ পর আবার চেষ্টা করুন');
    end if;
    return jsonb_build_object('ok', false, 'msg', 'মোবাইল নম্বর সঠিক নয়');
  end if;
  if p_method not in ('COD','bKash','Nagad','Rocket','Binance') then
    return jsonb_build_object('ok', false, 'msg', 'পেমেন্ট মাধ্যম সঠিক নয়');
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 10 then
    return jsonb_build_object('ok', false, 'msg', 'কার্ট খালি');
  end if;

  if not is_adm then
    if (k <> 'noip' and public._abuse_hit('book_ip', k, 30, interval '1 hour'))
       or public._abuse_hit('book_phone', p_phone, 8, interval '1 day')
       or public._abuse_hit('book_all', 'all', 400, interval '10 minutes') then
      return jsonb_build_object('ok', false, 'msg', 'অনেকগুলো অর্ডারের চেষ্টা হয়েছে — কিছুক্ষণ পর আবার চেষ্টা করুন');
    end if;
  end if;
  return public._create_book_order_core(p_name, p_phone, p_district, p_address, p_items, p_method, p_trx, p_sender, p_note, p_pending_payment);
end $$;
revoke all on function public.create_book_order(text,text,text,text,jsonb,text,text,text,text,boolean) from public;
grant execute on function public.create_book_order(text,text,text,text,jsonb,text,text,text,text,boolean) to anon, authenticated;

create or replace function public.track_book_order(p_id text, p_phone text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k text := public._client_key(); oid text := upper(trim(coalesce(p_id, '')));
        ph text := regexp_replace(coalesce(p_phone, ''), '\s+', '', 'g'); r jsonb;
begin
  if random() < 0.02 then delete from public.abuse_log where at < now() - interval '2 days'; end if;
  if (k <> 'noip' and (select count(*) from public.abuse_log where kind = 'track_fail' and key = k and at > now() - interval '10 minutes') >= 15)
     or (select count(*) from public.abuse_log where kind = 'track_fail_id' and key = left(oid, 80) and at > now() - interval '10 minutes') >= 8 then
    return jsonb_build_object('ok', false, 'msg', 'অনেকবার চেষ্টা হয়েছে — ১০ মিনিট পর আবার চেষ্টা করুন');
  end if;
  select jsonb_build_object('ok', true, 'id', id, 'status', status, 'total', total, 'subtotal', subtotal,
    'shipping', shipping, 'method', method, 'courier', courier, 'tracking', tracking, 'items', items, 'date', created_at,
    'confirmed_at', confirmed_at, 'shipped_at', shipped_at, 'delivered_at', delivered_at, 'cancelled_at', cancelled_at,
    'district', district) into r from public.book_orders where id = oid and phone = ph;
  if r is null then
    insert into public.abuse_log(kind, key) values ('track_fail', k), ('track_fail_id', left(oid, 80));
    return jsonb_build_object('ok', false, 'msg', 'অর্ডার পাওয়া যায়নি');
  end if;
  return r;
end $$;
revoke all on function public.track_book_order(text, text) from public;
grant execute on function public.track_book_order(text, text) to anon, authenticated;

-- ---------- 6. Restore step33's smc.onb transaction-local reset inside complete_onboarding ----------
create or replace function public.complete_onboarding(
  p_name text, p_phone text, p_division text, p_dist text, p_cls text, p_terms boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  nm  text := btrim(coalesce(p_name, ''));
  ph  text := btrim(coalesce(p_phone, ''));
  dv  text := btrim(coalesce(p_division, ''));
  di  text := btrim(coalesce(p_dist, ''));
  cl  text := btrim(coalesce(p_cls, ''));
begin
  if uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if char_length(nm) < 2 or char_length(nm) > 80 then raise exception 'name is required' using errcode = '22023'; end if;
  if ph !~ '^01[3-9][0-9]{8}$'                    then raise exception 'phone number is invalid' using errcode = '22023'; end if;
  if dv = '' or char_length(dv) > 60              then raise exception 'division is required' using errcode = '22023'; end if;
  if di = '' or char_length(di) > 60              then raise exception 'district is required' using errcode = '22023'; end if;
  if cl = '' or char_length(cl) > 40              then raise exception 'class is required' using errcode = '22023'; end if;
  if not coalesce(p_terms, false)                 then raise exception 'terms must be accepted' using errcode = '22023'; end if;

  if exists (
    select 1 from public.profiles
    where id = uid
      and onboarded_at is not null
      and nullif(btrim(coalesce(cls, '')), '') is not null
      and cls is distinct from cl
      and not public.is_admin()
  ) then
    raise exception 'permission_denied: ক্লাস পরিবর্তন করতে অ্যাডমিনের সাথে যোগাযোগ করুন' using errcode = '42501';
  end if;

  perform set_config('smc.onb', '1', true);
  begin
    update public.profiles
       set name = nm, phone = ph, division = dv, dist = di, cls = cl,
           onboarded_at = coalesce(onboarded_at, now()), terms_accepted_at = coalesce(terms_accepted_at, now())
     where id = uid;
  exception when unique_violation then
    perform set_config('smc.onb', '', true);
    raise exception 'this phone number is already registered' using errcode = '23505';
  end;
  perform set_config('smc.onb', '', true);
  if not found then raise exception 'profile not found' using errcode = 'P0002'; end if;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.complete_onboarding(text, text, text, text, text, boolean) from public, anon;
grant execute on function public.complete_onboarding(text, text, text, text, text, boolean) to authenticated;
