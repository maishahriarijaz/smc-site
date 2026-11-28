-- ============================================================
-- Step 40: MCQ Full Workability + Class Sync + Real-Time Fixes
-- Idempotent / safe to re-run.
-- ============================================================

-- 1) Backfill mcq_classes from existing DB batches and student profiles.cls
insert into public.mcq_classes (name, sort)
select b.name, coalesce(b.sort, 0)
from public.batches b
where length(btrim(coalesce(b.name, ''))) between 1 and 80
on conflict (name) do nothing;

insert into public.mcq_classes (name, sort)
select distinct btrim(p.cls), 100
from public.profiles p
where length(btrim(coalesce(p.cls, ''))) between 1 and 80
on conflict (name) do nothing;

-- 2) Auto-sync future batches into mcq_classes
create or replace function public.sync_batch_to_mcq_class()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if length(btrim(coalesce(new.name, ''))) between 1 and 80 then
    insert into public.mcq_classes (name, sort)
    values (btrim(new.name), coalesce(new.sort, 0))
    on conflict (name) do nothing;
  end if;
  return new;
end $$;

drop trigger if exists trg_batches_sync_mcq_class on public.batches;
create trigger trg_batches_sync_mcq_class
  after insert or update of name on public.batches
  for each row execute function public.sync_batch_to_mcq_class();

-- 3) Persist shuffled question order on mcq_attempts so refresh keeps exact order
alter table public.mcq_attempts
  add column if not exists question_order uuid[];

-- 4) Class-wise get_mcq_catalog(): matches student's profiles.cls (plus all-class exams)
create or replace function public.get_mcq_catalog() returns jsonb
language sql stable security definer set search_path = public as $$
  with me as (
    select btrim(coalesce(cls, '')) as cls
    from public.profiles
    where id = auth.uid()
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', e.id, 'title', e.title, 'class_name', e.class_name, 'subject', e.subject, 'topic', e.topic,
    'exam_type', e.exam_type, 'duration_min', e.duration_min, 'max_attempts', e.max_attempts, 'neg_mark', e.neg_mark,
    'starts_at', e.starts_at, 'ends_at', e.ends_at, 'pre_minutes', e.pre_minutes, 'live_state', e.live_state,
    'questions', (select count(*) from mcq_questions q where q.exam_id = e.id),
    'my_attempts', (select count(*) from mcq_attempts a where a.exam_id = e.id and a.user_id = auth.uid()),
    'student_class', nullif((select cls from me), ''),
    'server_now', now())
    order by e.starts_at nulls last, e.title), '[]'::jsonb)
  from mcq_exams e
  where e.published and auth.uid() is not null
    and (e.ends_at is null or e.ends_at > now() - interval '30 days')
    and (
      nullif((select cls from me), '') is null
      or nullif(btrim(coalesce(e.class_name, '')), '') is null
      or lower(btrim(e.class_name)) = lower((select cls from me))
    );
$$;

-- 5) start_exam: save & restore question_order, block resume if live exam ended
create or replace function public.start_exam(p_exam uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e public.mcq_exams; n int; me uuid := auth.uid(); dl timestamptz; at_row mcq_attempts;
        v_order uuid[];
begin
  if me is null then return jsonb_build_object('ok', false, 'code', 'auth', 'msg', 'লগইন করুন'); end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text || p_exam::text, 0));

  select * into e from mcq_exams where id = p_exam and published;
  if not found then return jsonb_build_object('ok', false, 'code', 'closed', 'msg', 'পরীক্ষা চালু নেই'); end if;
  if exists (select 1 from student_flags where user_id = me and blocked) then
    return jsonb_build_object('ok', false, 'code', 'blocked', 'msg', 'অ্যাকাউন্ট ব্লক করা আছে'); end if;

  perform mcq_finalize_stale(p_exam);

  -- Resume open attempt unless live exam has ended
  select * into at_row from mcq_attempts
    where exam_id = p_exam and user_id = me and submitted_at is null order by started_at desc limit 1;
  if found then
    if e.exam_type = 'live' and e.live_state = 'ended' then
      return jsonb_build_object('ok', false, 'code', 'ended', 'msg', 'লাইভ পরীক্ষা শেষ হয়ে গেছে');
    end if;
    dl := mcq_deadline(e, at_row);
    return jsonb_build_object('ok', true, 'resumed', true, 'attempt', at_row.id, 'duration_min', e.duration_min,
      'started_at', at_row.started_at, 'deadline', dl, 'server_now', now(), 'seconds_left', greatest(0, extract(epoch from dl - now()))::int,
      'draft', coalesce(at_row.draft, '{}'::jsonb), 'shuffle_opts', e.shuffle_opts, 'floor_zero', e.floor_zero,
      'neg_mark', e.neg_mark, 'exam_type', e.exam_type,
      'questions', (select jsonb_agg(jsonb_build_object('id', q.id, 'q', q.q, 'options', q.options)
                      order by coalesce(array_position(at_row.question_order, q.id), 999999), q.pos, q.id)
                    from mcq_questions q where q.exam_id = p_exam));
  end if;

  if e.exam_type = 'live' then
    if e.live_state <> 'running' or e.live_started_at is null then
      return jsonb_build_object('ok', false, 'code', 'live_not_running', 'live_state', e.live_state,
        'server_now', now(), 'msg', 'লাইভ পরীক্ষা এখনো শুরু হয়নি');
    end if;
    if now() > e.live_started_at + make_interval(mins => e.duration_min) then
      return jsonb_build_object('ok', false, 'code', 'ended', 'msg', 'লাইভ পরীক্ষা শেষ হয়ে গেছে'); end if;
  else
    if e.starts_at is not null and e.starts_at > now() then
      return jsonb_build_object('ok', false, 'code', 'not_started', 'starts_at', e.starts_at, 'server_now', now(),
        'msg', 'পরীক্ষা এখনো শুরু হয়নি'); end if;
    if e.ends_at is not null and e.ends_at < now() then
      return jsonb_build_object('ok', false, 'code', 'ended', 'msg', 'এই পরীক্ষার সময় শেষ হয়ে গেছে'); end if;
  end if;

  select count(*) into n from mcq_attempts where exam_id = p_exam and user_id = me;
  if n >= e.max_attempts then return jsonb_build_object('ok', false, 'code', 'limit', 'msg', 'চেষ্টার লিমিট শেষ'); end if;
  if not exists (select 1 from mcq_questions where exam_id = p_exam) then
    return jsonb_build_object('ok', false, 'code', 'empty', 'msg', 'এই পরীক্ষায় কোনো প্রশ্ন নেই'); end if;

  select array_agg(q.id order by case when e.shuffle_q then random() end, q.pos, q.id)
    into v_order
    from mcq_questions q where q.exam_id = p_exam;

  insert into mcq_attempts(exam_id, user_id, question_order) values (p_exam, me, v_order) returning * into at_row;
  dl := mcq_deadline(e, at_row);
  return jsonb_build_object('ok', true, 'resumed', false, 'attempt', at_row.id, 'duration_min', e.duration_min,
    'started_at', at_row.started_at, 'deadline', dl, 'server_now', now(), 'seconds_left', greatest(0, extract(epoch from dl - now()))::int,
    'shuffle_opts', e.shuffle_opts, 'floor_zero', e.floor_zero, 'neg_mark', e.neg_mark, 'exam_type', e.exam_type,
    'questions', (select jsonb_agg(jsonb_build_object('id', q.id, 'q', q.q, 'options', q.options)
                    order by coalesce(array_position(v_order, q.id), 999999), q.pos, q.id)
                  from mcq_questions q where q.exam_id = p_exam));
end $$;

-- 6) save_exam_progress: strict deadline (no 30s post-deadline draft writes) & reject ended live exams
create or replace function public.save_exam_progress(p_attempt uuid, p_answers jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a mcq_attempts; e mcq_exams;
begin
  select * into a from mcq_attempts where id = p_attempt and user_id = auth.uid() and submitted_at is null;
  if not found then return jsonb_build_object('ok', false); end if;
  select * into e from mcq_exams where id = a.exam_id;
  if (e.exam_type = 'live' and e.live_state = 'ended') or now() > mcq_deadline(e, a) then
    return jsonb_build_object('ok', false, 'code', 'late');
  end if;
  if jsonb_typeof(p_answers) <> 'object' or octet_length(p_answers::text) > 20000 then
    return jsonb_build_object('ok', false, 'code', 'bad'); end if;
  update mcq_attempts set draft = p_answers where id = p_attempt;
  return jsonb_build_object('ok', true);
end $$;

-- 7) log_exam_warning: server-side auto-submit on 3rd tab-switch warning
create or replace function public.log_exam_warning(p_attempt uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare w int; a mcq_attempts; e mcq_exams; r record; s numeric;
begin
  update mcq_attempts set warns = warns + 1, flagged = (warns + 1 >= 3)
    where id = p_attempt and user_id = auth.uid() and submitted_at is null
    returning * into a;
  if not found then return jsonb_build_object('ok', false); end if;
  w := a.warns;
  if w >= 3 then
    select * into e from mcq_exams where id = a.exam_id;
    select * into r from mcq_grade(e.id, coalesce(a.draft, '{}'::jsonb));
    s := mcq_score(e, r.correct, r.wrong);
    update mcq_attempts set
      submitted_at = now(), answers = coalesce(a.draft, '{}'::jsonb),
      score = s, correct = r.correct, wrong = r.wrong, skipped = r.skipped, total = r.total,
      seconds = greatest(0, extract(epoch from now() - a.started_at))::int,
      auto_closed = true
      where id = a.id and submitted_at is null;
  end if;
  return jsonb_build_object('ok', true, 'warns', w, 'auto_submitted', (w >= 3));
end $$;

-- 8) admin_live_end & admin_live_reset: force-finalize open attempts immediately
create or replace function public.admin_live_end(p_exam uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e mcq_exams; a mcq_attempts; r record; s numeric; n int := 0;
begin
  perform mcq_require_admin();
  update mcq_exams set live_state = 'ended' where id = p_exam and exam_type = 'live' returning * into e;
  if not found then raise exception 'not a live exam'; end if;
  for a in select * from mcq_attempts where exam_id = p_exam and submitted_at is null for update skip locked loop
    select * into r from mcq_grade(p_exam, coalesce(a.draft, '{}'::jsonb));
    s := mcq_score(e, r.correct, r.wrong);
    update mcq_attempts set submitted_at = now(), answers = coalesce(a.draft, '{}'::jsonb),
      score = s, correct = r.correct, wrong = r.wrong, skipped = r.skipped, total = r.total,
      seconds = greatest(0, extract(epoch from now() - a.started_at))::int, auto_closed = true
      where id = a.id;
    n := n + 1;
  end loop;
  return jsonb_build_object('ok', true, 'finalized', n);
end $$;

create or replace function public.admin_live_reset(p_exam uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e mcq_exams; a mcq_attempts; r record; s numeric;
begin
  perform mcq_require_admin();
  select * into e from mcq_exams where id = p_exam and exam_type = 'live';
  if not found then raise exception 'not a live exam'; end if;
  for a in select * from mcq_attempts where exam_id = p_exam and submitted_at is null for update skip locked loop
    select * into r from mcq_grade(p_exam, coalesce(a.draft, '{}'::jsonb));
    s := mcq_score(e, r.correct, r.wrong);
    update mcq_attempts set submitted_at = now(), answers = coalesce(a.draft, '{}'::jsonb),
      score = s, correct = r.correct, wrong = r.wrong, skipped = r.skipped, total = r.total,
      seconds = greatest(0, extract(epoch from now() - a.started_at))::int, auto_closed = true
      where id = a.id;
  end loop;
  update mcq_exams set live_state = 'idle', live_started_at = null where id = p_exam;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.get_mcq_catalog() from public, anon;
grant execute on function public.get_mcq_catalog() to authenticated;
revoke all on function public.start_exam(uuid) from public, anon;
grant execute on function public.start_exam(uuid) to authenticated;
revoke all on function public.save_exam_progress(uuid, jsonb) from public, anon;
grant execute on function public.save_exam_progress(uuid, jsonb) to authenticated;
revoke all on function public.log_exam_warning(uuid) from public, anon;
grant execute on function public.log_exam_warning(uuid) to authenticated;
revoke all on function public.admin_live_end(uuid) from public, anon;
grant execute on function public.admin_live_end(uuid) to authenticated;
revoke all on function public.admin_live_reset(uuid) from public, anon;
grant execute on function public.admin_live_reset(uuid) to authenticated;

-- 9) Expose scheduled future MCQ exams on the public website (keys never included)
create or replace function public.get_public_site() returns jsonb
language sql stable security definer set search_path = public as $$
select jsonb_build_object(
  'settings', coalesce((select jsonb_object_agg(substr(key, 5), value)
                        from public.site_settings where key like 'pub.%'), '{}'::jsonb),
  'batches',  coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name) order by sort, name)
                        from public.batches where active), '[]'::jsonb),
  'teachers', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'role', role,
                          'bio', bio, 'avatar', avatar_url, 'color', color) order by sort, name)
                        from public.teachers where active), '[]'::jsonb),
  'courses',  coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.id, 'title', c.title, 'short_title', c.short_title, 'cat', c.cat, 'cat_key', c.cat_key,
      'h1', c.banner_h1, 'h2', c.banner_h2, 'chips', c.chips, 'batch', b.name,
      'price', c.price, 'old_price', c.old_price, 'duration', c.duration, 'buy_url', c.buy_url,
      'theme', c.theme, 'thumbnail', c.thumbnail,
      'includes', c.includes, 'who', c.who, 'about', c.about, 'faq', c.faq, 'bundles', c.bundles,
      'enrolled', c.enrolled_offset + en.n,
      'review_count', rv.n + c.reviews_seed,
      'rating', case when rv.n + c.reviews_seed = 0 then null
                     else round((rv.s + coalesce(c.rating_seed, 0) * c.reviews_seed)::numeric
                                / (rv.n + c.reviews_seed), 1) end,
      'teachers', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'role', t.role,
                          'avatar', t.avatar_url)   -- CHANGED (v20): teacher photo on the course page
                          order by t.sort, t.name), '[]'::jsonb)
                   from public.course_teachers ct join public.teachers t on t.id = ct.teacher_id
                   where ct.course_id = c.id and t.active),
      'outline', (select coalesce(jsonb_agg(jsonb_build_object('title', s.title, 'subtitle', s.subtitle,
                          'chapters', (select coalesce(jsonb_agg(ch.title order by ch.sort, ch.title), '[]'::jsonb)
                                       from public.chapters ch where ch.subject_id = s.id))
                          order by s.sort, s.title), '[]'::jsonb)
                  from public.subjects s where s.course_id = c.id)
    ) order by c.sort, c.created_at)
    from public.courses c
    left join public.batches b on b.id = c.batch_id
    cross join lateral (select count(*) as n from public.enrollments e where e.course_id = c.id) en
    cross join lateral (select count(*) as n, coalesce(sum(r.rating), 0) as s
                        from public.reviews r where r.course_id = c.id and r.status = 'approved') rv
    where c.status = 'published'), '[]'::jsonb),
  'routine',  coalesce((select jsonb_agg(jsonb_build_object('day', day_idx, 'time', time_label,
                          'subject', subject, 'kind', kind, 'teacher', teacher) order by day_idx, sort)
                        from public.routine_items where course_id is null), '[]'::jsonb),
  'marathons', coalesce((select jsonb_agg(jsonb_build_object('title', title, 'descr', descr,
                          'when', when_label, 'teacher', teacher) order by sort, title)
                         from public.marathons where active), '[]'::jsonb),
  'books',    coalesce((select jsonb_agg(jsonb_build_object('id', id, 'title', title, 'subtitle', subtitle,
                          'author', author, 'cat', cat, 'status', status, 'price', price, 'old_price', old_price,
                          'pages', pages, 'rating', rating, 'reviews', reviews, 'tag', tag,
                          'color_a', color_a, 'color_b', color_b, 'symbol', symbol,
                          'cover', cover,                            -- CHANGED (B-01): real cover image
                          'description', description, 'features', features) order by sort, title)
                        from public.books where status in ('pub', 'soon')), '[]'::jsonb),
  'testimonials', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'badge', badge, 'quote', quote)
                          order by sort, name) from public.testimonials where active), '[]'::jsonb),
  -- CHANGED (MCQ): published, in-window exams from the step7 server-graded engine.
  -- Answers are NOT here - questions/keys are delivered only by start_exam after login.
  'mcq_exams', coalesce((select jsonb_agg(jsonb_build_object(
                          'id', e.id, 'title', e.title, 'class_name', e.class_name,
                          'subject', e.subject, 'topic', e.topic, 'exam_type', e.exam_type,
                          'duration_min', e.duration_min, 'max_attempts', e.max_attempts, 'neg_mark', e.neg_mark,
                          'starts_at', e.starts_at, 'ends_at', e.ends_at, 'pre_minutes', e.pre_minutes,
                          'live_state', e.live_state, 'server_now', now(),
                          'questions', (select count(*) from public.mcq_questions q where q.exam_id = e.id))
                        order by e.starts_at nulls last, e.title)
                        from public.mcq_exams e
                        where e.published
                          and (e.ends_at is null or e.ends_at >= now())), '[]'::jsonb)
);
$$;
revoke all on function public.get_public_site() from public;
grant execute on function public.get_public_site() to anon, authenticated;

