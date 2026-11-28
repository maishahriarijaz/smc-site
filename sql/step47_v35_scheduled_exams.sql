-- ============================================================
-- Step 47: v35 Part 2 - scheduled-only exams, public or course audience
-- Run AFTER step46. Idempotent / safe to re-run. Apply to the database BEFORE uploading the v35 admin page.
--
-- New rules (see docs/CHANGELOG.md, v35):
--   1. Every exam has a start time, an end time and a duration. There is no "live now" exam.
--   2. Every exam is either PUBLIC (any signed-in, onboarded student; the optional class filter still applies)
--      or COURSE (only students enrolled in that course; the class filter is not used).
--   3. Before the start time a student gets a countdown (start_exam returns starts_at + seconds_to_start).
--   4. Late joiners: the timer stops at the exam's end time (deadline = least(start + duration, ends_at)).
--
-- What this file does
--   * mcq_exams: audience + course_id; review_mode now defaults to 'after_submit'
--   * triggers: schedule guard (publish needs a schedule, exam_type is always 'scheduled', schedule is locked once
--     students have started) and a delete guard (an exam with submitted results can no longer be deleted by accident -
--     mcq_attempts.exam_id is ON DELETE CASCADE, so deleting the exam used to erase every student's result)
--   * exams_read RLS, get_mcq_catalog(), start_exam(), exam_ranking(): audience-aware
--   * exam_review(): FIX. step46's version read k.explanation, a column that does not exist on mcq_answer_keys
--     (the explanation lives on mcq_questions), so every review call failed with "column k.explanation does not exist"
--   * get_public_site(): the anonymous 'mcq_exams' list now holds public-audience exams only (course exam titles
--     must not be readable by visitors)
--   * admin_exam_list(): one call for the admin page (exams with status, question and result counts, and the course list)
--
-- Not changed on purpose: submit_exam / save_exam_progress / log_exam_warning / mcq_finalize_stale (they only use
-- mcq_deadline(), which is redefined below), and the old live RPCs (admin_live_*, live_exam_status). Those stay in
-- the database, unused. No existing row is modified.
-- ============================================================

-- 1) Columns ------------------------------------------------------------------------------------------------------
alter table public.mcq_exams
  add column if not exists audience  text not null default 'public',
  add column if not exists course_id text references public.courses(id) on delete set null;

alter table public.mcq_exams drop constraint if exists mcq_exams_audience_chk;
alter table public.mcq_exams add constraint mcq_exams_audience_chk check (audience in ('public', 'course'));

create index if not exists mcq_exams_course_idx on public.mcq_exams (course_id) where course_id is not null;

-- decision 3 (default): answers and explanations are shown right after the student submits. Per-exam setting.
alter table public.mcq_exams alter column review_mode set default 'after_submit';

-- 2) Deadline: scheduled-only (the live branch of step38 is gone) ------------------------------------------------------
create or replace function public.mcq_deadline(e public.mcq_exams, a public.mcq_attempts) returns timestamptz
language sql stable as $$
  select least(
    a.started_at + make_interval(mins => e.duration_min),
    coalesce(e.ends_at, 'infinity'::timestamptz));
$$;

-- 3) Internal helpers (NOT granted to API roles) ---------------------------------------------------------------------
-- 3a) may this user take (and see) this exam?  course -> enrolled; public -> class filter (strict, whitespace/case tolerant)
create or replace function public.mcq_exam_access(e public.mcq_exams, p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when p_user is null then false
    when e.audience = 'course' then
      e.course_id is not null
      and exists (select 1 from public.enrollments en where en.user_id = p_user and en.course_id = e.course_id)
    else
      nullif(btrim(coalesce(e.class_name, '')), '') is null
      or lower(regexp_replace(btrim(e.class_name), '\s+', ' ', 'g')) = coalesce((
           select lower(nullif(regexp_replace(btrim(coalesce(pr.cls, '')), '\s+', ' ', 'g'), ''))
           from public.profiles pr where pr.id = p_user), '')
  end;
$$;

-- 3b) the status the admin page shows: draft | scheduled | running | finished
create or replace function public.mcq_exam_status(e public.mcq_exams) returns text
language sql stable as $$
  select case
    when not e.published or e.starts_at is null or e.ends_at is null then 'draft'
    when now() < e.starts_at then 'scheduled'
    when now() < e.ends_at   then 'running'
    else 'finished'
  end;
$$;

-- 4) Triggers --------------------------------------------------------------------------------------------------------
create or replace function public.mcq_schedule_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  new.exam_type := 'scheduled';                       -- "live" exams are retired
  if new.audience = 'public' then new.course_id := null; end if;

  -- a course exam must name its course (a course that is deleted later only blanks course_id; that is allowed)
  if new.audience = 'course' and new.course_id is null
     and (tg_op = 'INSERT' or old.audience is distinct from 'course' or old.course_id is null) then
    raise exception 'Course exam needs a course';
  end if;

  -- once students have started, the start time and duration are fixed (the end time may still be extended)
  if tg_op = 'UPDATE' and old.published and old.starts_at is not null and old.starts_at <= now()
     and (new.starts_at is distinct from old.starts_at or new.duration_min is distinct from old.duration_min)
     and exists (select 1 from public.mcq_attempts where exam_id = old.id) then
    raise exception 'Cannot change the start time or duration after students have started';
  end if;

  -- publishing (or changing the schedule of a published exam) needs a valid schedule
  if new.published and (tg_op = 'INSERT' or not old.published
       or new.starts_at is distinct from old.starts_at or new.ends_at is distinct from old.ends_at
       or new.duration_min is distinct from old.duration_min) then
    if new.starts_at is null or new.ends_at is null then
      raise exception 'Cannot publish: set the start time and end time'; end if;
    if new.ends_at < new.starts_at + make_interval(mins => new.duration_min) then
      raise exception 'Cannot publish: the end time must leave room for the full duration'; end if;
    if (tg_op = 'INSERT' or not old.published) and new.ends_at <= now() then
      raise exception 'Cannot publish: the end time is already in the past'; end if;
  end if;
  return new;
end $$;

drop trigger if exists mcq_schedule_guard_t on public.mcq_exams;
create trigger mcq_schedule_guard_t before insert or update on public.mcq_exams
  for each row execute function public.mcq_schedule_guard();

create or replace function public.mcq_delete_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if exists (select 1 from public.mcq_attempts where exam_id = old.id and submitted_at is not null) then
    raise exception 'Cannot delete: this exam already has submitted results';
  end if;
  return old;
end $$;

drop trigger if exists mcq_delete_guard_t on public.mcq_exams;
create trigger mcq_delete_guard_t before delete on public.mcq_exams
  for each row execute function public.mcq_delete_guard();

-- 5) Row-level security: a student reads only exams they may take --------------------------------------------------------
drop policy if exists exams_read on public.mcq_exams;
create policy exams_read on public.mcq_exams
  for select to authenticated
  using (
    public.has_role(array['admin', 'editor', 'support'])
    or (
      published and starts_at is not null and ends_at is not null
      and (
        (audience = 'course' and course_id is not null
          and exists (select 1 from public.enrollments en where en.user_id = auth.uid() and en.course_id = mcq_exams.course_id))
        or (audience = 'public' and (
          nullif(btrim(coalesce(class_name, '')), '') is null
          or lower(regexp_replace(btrim(class_name), '\s+', ' ', 'g')) = coalesce((
               select lower(nullif(regexp_replace(btrim(coalesce(cls, '')), '\s+', ' ', 'g'), ''))
               from public.profiles where id = auth.uid()), '')))
      )
    )
  );

-- 6) Student catalogue: public exams + exams of enrolled courses, each with a state ------------------------------------------
--    state: upcoming | open | finished (server clock). Old keys are kept; new keys are additive.
create or replace function public.get_mcq_catalog() returns jsonb
language sql stable security definer set search_path = public as $$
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
  where e.published and auth.uid() is not null and public.is_onboarded()
    and e.starts_at is not null and e.ends_at is not null
    and public.mcq_exam_access(e, auth.uid())
    and (e.ends_at > now() - interval '30 days'
         or exists (select 1 from public.mcq_attempts a
                    where a.exam_id = e.id and a.user_id = auth.uid() and a.submitted_at is not null));
$$;

revoke all on function public.get_mcq_catalog() from public, anon;
grant execute on function public.get_mcq_catalog() to authenticated;

-- 7) start_exam: audience check, schedule required, countdown data on an early start --------------------------------------
create or replace function public.start_exam(p_exam uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e public.mcq_exams; n int; me uuid := auth.uid(); dl timestamptz; at_row mcq_attempts; v_order uuid[];
begin
  if me is null then return jsonb_build_object('ok', false, 'code', 'auth', 'msg', 'লগইন করুন'); end if;
  if not public.is_onboarded() then
    return jsonb_build_object('ok', false, 'code', 'profile_incomplete', 'msg', 'প্রোফাইল সম্পূর্ণ করার পর পরীক্ষা দিতে পারবেন');
  end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text || p_exam::text, 0));

  select * into e from mcq_exams where id = p_exam and published;
  if not found then return jsonb_build_object('ok', false, 'code', 'closed', 'msg', 'পরীক্ষা চালু নেই'); end if;

  -- who may take it (checked before anything about the schedule is revealed)
  if not public.mcq_exam_access(e, me) then
    if e.audience = 'course' then
      return jsonb_build_object('ok', false, 'code', 'not_enrolled', 'msg', 'এই পরীক্ষাটি শুধু কোর্সে ভর্তি শিক্ষার্থীদের জন্য');
    end if;
    return jsonb_build_object('ok', false, 'code', 'class_mismatch', 'msg', 'এই পরীক্ষাটি আপনার ক্লাসের জন্য নয়');
  end if;

  if exists (select 1 from student_flags where user_id = me and blocked) then
    return jsonb_build_object('ok', false, 'code', 'blocked', 'msg', 'অ্যাকাউন্ট ব্লক করা আছে'); end if;

  if e.starts_at is null or e.ends_at is null then
    return jsonb_build_object('ok', false, 'code', 'not_scheduled', 'msg', 'পরীক্ষার সময় এখনো নির্ধারিত হয়নি'); end if;

  perform mcq_finalize_stale(p_exam);

  -- resume an attempt that is still running (a page refresh must not burn another attempt)
  select * into at_row from mcq_attempts
    where exam_id = p_exam and user_id = me and submitted_at is null order by started_at desc limit 1;
  if found then
    dl := mcq_deadline(e, at_row);
    return jsonb_build_object('ok', true, 'resumed', true, 'attempt', at_row.id, 'title', e.title,
      'duration_min', e.duration_min, 'started_at', at_row.started_at, 'deadline', dl, 'server_now', now(),
      'seconds_left', greatest(0, extract(epoch from dl - now()))::int,
      'late_join', dl < at_row.started_at + make_interval(mins => e.duration_min),
      'draft', coalesce(at_row.draft, '{}'::jsonb), 'draft_version', coalesce(at_row.draft_version, 0),
      'shuffle_opts', e.shuffle_opts, 'floor_zero', e.floor_zero, 'neg_mark', e.neg_mark, 'exam_type', 'scheduled',
      'questions', (select jsonb_agg(jsonb_build_object('id', q.id, 'q', q.q, 'options', q.options)
                      order by coalesce(array_position(at_row.question_order, q.id), 999999), q.pos, q.id)
                    from mcq_questions q where q.exam_id = p_exam));
  end if;

  if e.starts_at > now() then
    return jsonb_build_object('ok', false, 'code', 'not_started', 'title', e.title, 'starts_at', e.starts_at,
      'ends_at', e.ends_at, 'duration_min', e.duration_min, 'pre_minutes', e.pre_minutes, 'server_now', now(),
      'seconds_to_start', ceil(extract(epoch from e.starts_at - now()))::int, 'msg', 'পরীক্ষা এখনো শুরু হয়নি');
  end if;
  if e.ends_at <= now() then
    return jsonb_build_object('ok', false, 'code', 'ended', 'msg', 'এই পরীক্ষার সময় শেষ হয়ে গেছে'); end if;

  select count(*) into n from mcq_attempts where exam_id = p_exam and user_id = me;
  if n >= e.max_attempts then return jsonb_build_object('ok', false, 'code', 'limit', 'msg', 'চেষ্টার লিমিট শেষ'); end if;
  if not exists (select 1 from mcq_questions where exam_id = p_exam) then
    return jsonb_build_object('ok', false, 'code', 'empty', 'msg', 'এই পরীক্ষায় কোনো প্রশ্ন নেই'); end if;

  select array_agg(q.id order by case when e.shuffle_q then random() end, q.pos, q.id)
    into v_order from mcq_questions q where q.exam_id = p_exam;

  insert into mcq_attempts(exam_id, user_id, question_order, draft_version)
    values (p_exam, me, v_order, 0) returning * into at_row;
  dl := mcq_deadline(e, at_row);
  return jsonb_build_object('ok', true, 'resumed', false, 'attempt', at_row.id, 'title', e.title,
    'duration_min', e.duration_min, 'started_at', at_row.started_at, 'deadline', dl, 'server_now', now(),
    'seconds_left', greatest(0, extract(epoch from dl - now()))::int,
    'late_join', dl < at_row.started_at + make_interval(mins => e.duration_min),
    'draft_version', 0, 'shuffle_opts', e.shuffle_opts, 'floor_zero', e.floor_zero, 'neg_mark', e.neg_mark,
    'exam_type', 'scheduled',
    'questions', (select jsonb_agg(jsonb_build_object('id', q.id, 'q', q.q, 'options', q.options)
                    order by coalesce(array_position(v_order, q.id), 999999), q.pos, q.id)
                  from mcq_questions q where q.exam_id = p_exam));
end $$;

revoke all on function public.start_exam(uuid) from public, anon;
grant execute on function public.start_exam(uuid) to authenticated;

-- 8) exam_review: FIX (explanation comes from mcq_questions) + scheduled-only release rules ---------------------------------
--    never        -> never
--    after_submit -> once the student has used every attempt, or the exam window is over
--    after_end    -> only when the exam window is over
create or replace function public.exam_review(p_attempt uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a mcq_attempts; e mcq_exams; used int; allowed boolean; window_over boolean;
begin
  if not public.is_onboarded() then
    return jsonb_build_object('ok', false, 'msg', 'প্রোফাইল সম্পূর্ণ করুন');
  end if;
  select * into a from mcq_attempts where id = p_attempt and user_id = auth.uid() and submitted_at is not null;
  if not found then return jsonb_build_object('ok', false, 'msg', 'ফলাফল পাওয়া যায়নি'); end if;
  select * into e from mcq_exams where id = a.exam_id;
  select count(*) into used from mcq_attempts where exam_id = e.id and user_id = a.user_id;
  window_over := e.ends_at is not null and e.ends_at < now();
  allowed := case e.review_mode
    when 'never'        then false
    when 'after_submit' then used >= e.max_attempts or window_over
    else window_over
  end;
  if not allowed then
    return jsonb_build_object('ok', true, 'available', false, 'review_mode', e.review_mode, 'ends_at', e.ends_at,
      'server_now', now());
  end if;
  return jsonb_build_object('ok', true, 'available', true, 'title', e.title,
    'score', a.score, 'correct', a.correct, 'wrong', a.wrong, 'skipped', a.skipped, 'total', a.total,
    'items', coalesce((select jsonb_agg(jsonb_build_object(
      'id', q.id, 'q', q.q, 'options', q.options, 'correct', k.correct,
      'explanation', q.explanation, 'topic', q.topic,
      'given', case when (a.answers ->> q.id::text) ~ '^[0-9]{1,2}$' then (a.answers ->> q.id::text)::int end)
      order by coalesce(array_position(a.question_order, q.id), 999999), q.pos, q.id)
      from mcq_questions q join mcq_answer_keys k on k.question_id = q.id where q.exam_id = e.id), '[]'::jsonb));
end $$;

revoke all on function public.exam_review(uuid) from public, anon;
grant execute on function public.exam_review(uuid) to authenticated;

-- 9) exam_ranking: only for students who may take the exam (same output as step7) -----------------------------------------
create or replace function public.exam_ranking(p_exam uuid) returns table(rank bigint, name text, score numeric, seconds int)
language sql stable security definer set search_path = public as $$
  select rank() over (order by a.score desc, a.seconds), coalesce(p.name, 'Student'), a.score, a.seconds
  from (select distinct on (user_id) * from mcq_attempts where exam_id = p_exam and submitted_at is not null
        order by user_id, score desc) a
  left join profiles p on p.id = a.user_id
  where exists (select 1 from mcq_exams e where e.id = p_exam and e.published and public.mcq_exam_access(e, auth.uid()))
  order by 1 limit 100;
$$;

revoke all on function public.exam_ranking(uuid) from public, anon;
grant execute on function public.exam_ranking(uuid) to authenticated;

-- 10) Admin: one call for the exams page -------------------------------------------------------------------------------------
create or replace function public.admin_exam_list() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_role(array['admin', 'editor', 'support']) then
    raise exception 'not allowed' using errcode = '42501'; end if;
  return jsonb_build_object(
    'server_now', now(),
    'exams', coalesce((
      select jsonb_agg(to_jsonb(e) || jsonb_build_object(
        'status', public.mcq_exam_status(e),
        'question_count', (select count(*) from mcq_questions q where q.exam_id = e.id),
        'submitted_count', (select count(*) from mcq_attempts a where a.exam_id = e.id and a.submitted_at is not null),
        'course_title', (select c.title from courses c where c.id = e.course_id))
        order by e.created_at desc)
      from mcq_exams e), '[]'::jsonb),
    'courses', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'status', c.status) order by c.sort, c.title)
      from courses c), '[]'::jsonb));
end $$;

revoke all on function public.admin_exam_list() from public, anon;
grant execute on function public.admin_exam_list() to authenticated;

-- 11) Internal helpers and trigger functions: nobody calls them through the API ---------------------------------------------
revoke all on function public.mcq_deadline(public.mcq_exams, public.mcq_attempts),
  public.mcq_exam_access(public.mcq_exams, uuid), public.mcq_exam_status(public.mcq_exams),
  public.mcq_schedule_guard(), public.mcq_delete_guard() from public, anon, authenticated;

-- 12) get_public_site(): copy of the step43 function, only the 'mcq_exams' part changed ---------------------------------------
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
                          'gallery', coalesce(gallery, '{}'::text[]),   -- CHANGED (step43): extra book pictures (back cover, inside pages)
                          'description', description, 'features', features) order by sort, title)
                        from public.books where status in ('pub', 'soon')), '[]'::jsonb),
  'testimonials', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'badge', badge, 'quote', quote)
                          order by sort, name) from public.testimonials where active), '[]'::jsonb),
  -- CHANGED (v35 / step47): only PUBLIC-audience, scheduled, not-yet-finished exams. Course exams are never listed
  -- to visitors. Answers are NOT here: questions/keys are delivered only by start_exam after login.
  'mcq_exams', coalesce((select jsonb_agg(jsonb_build_object(
                          'id', e.id, 'title', e.title, 'class_name', e.class_name,
                          'subject', e.subject, 'topic', e.topic, 'exam_type', 'scheduled', 'audience', e.audience,
                          'duration_min', e.duration_min, 'max_attempts', e.max_attempts, 'neg_mark', e.neg_mark,
                          'starts_at', e.starts_at, 'ends_at', e.ends_at, 'pre_minutes', e.pre_minutes,
                          'live_state', 'idle', 'server_now', now(),
                          'questions', (select count(*) from public.mcq_questions q where q.exam_id = e.id))
                        order by e.starts_at nulls last, e.title)
                        from public.mcq_exams e
                        where e.published and e.audience = 'public'
                          and e.starts_at is not null and e.ends_at is not null
                          and e.ends_at >= now()), '[]'::jsonb)
);
$$;

revoke all on function public.get_public_site() from public;
grant execute on function public.get_public_site() to anon, authenticated;
