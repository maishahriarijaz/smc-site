-- ============================================================
-- Step 46: v33.2 / v33.3 Exam Integrity, Permanent Answer Locking & Onboarding Gate
-- Idempotent / safe to re-run. Run AFTER step45.
-- (Before v33.3 this was the second half of step45. If you already ran the old
--  step45 in full, running step45 + step46 again is safe: every statement is
--  create-or-replace / if-not-exists / drop-if-exists.)
-- v33.3 changes in this file:
--   * get_mcq_catalog(): class filter is now strict, same rule as start_exam()/exams_read
--     (before, a student with an empty class saw every exam, then start_exam refused them)
--   * submit_exam(): 3-second network grace after the deadline. Locked answers can never be
--     changed anyway (draft wins), so the grace only lets the last tap that was in flight arrive.
-- ============================================================

-- 6) M-01: Add draft_version to mcq_attempts for monotonic autosave ordering
alter table public.mcq_attempts
  add column if not exists draft_version bigint not null default 0;

-- 7) Onboarding gate in get_mcq_catalog()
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
  where e.published and auth.uid() is not null and public.is_onboarded()
    and (e.ends_at is null or e.ends_at > now() - interval '30 days')
    and (
      nullif(btrim(coalesce(e.class_name, '')), '') is null
      or lower(btrim(e.class_name)) = lower(coalesce((select cls from me), ''))
    );
$$;

revoke all on function public.get_mcq_catalog() from public, anon;
grant execute on function public.get_mcq_catalog() to authenticated;

-- 8) Update start_exam() to require is_onboarded() and return draft_version
create or replace function public.start_exam(p_exam uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e public.mcq_exams; n int; me uuid := auth.uid(); dl timestamptz; at_row mcq_attempts;
        v_order uuid[]; v_cls text;
begin
  if me is null then return jsonb_build_object('ok', false, 'code', 'auth', 'msg', 'লগইন করুন'); end if;
  if not public.is_onboarded() then
    return jsonb_build_object('ok', false, 'code', 'profile_incomplete', 'msg', 'প্রোফাইল সম্পূর্ণ করার পর পরীক্ষা দিতে পারবেন');
  end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text || p_exam::text, 0));

  select * into e from mcq_exams where id = p_exam and published;
  if not found then return jsonb_build_object('ok', false, 'code', 'closed', 'msg', 'পরীক্ষা চালু নেই'); end if;

  if nullif(btrim(coalesce(e.class_name, '')), '') is not null then
    select btrim(coalesce(cls, '')) into v_cls from public.profiles where id = me;
    if nullif(v_cls, '') is null or lower(btrim(e.class_name)) <> lower(v_cls) then
      return jsonb_build_object('ok', false, 'code', 'class_mismatch', 'msg', 'এই পরীক্ষাটি আপনার ক্লাসের জন্য নয়');
    end if;
  end if;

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
      'draft', coalesce(at_row.draft, '{}'::jsonb), 'draft_version', coalesce(at_row.draft_version, 0),
      'shuffle_opts', e.shuffle_opts, 'floor_zero', e.floor_zero, 'neg_mark', e.neg_mark, 'exam_type', e.exam_type,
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

  insert into mcq_attempts(exam_id, user_id, question_order, draft_version) values (p_exam, me, v_order, 0) returning * into at_row;
  dl := mcq_deadline(e, at_row);
  return jsonb_build_object('ok', true, 'resumed', false, 'attempt', at_row.id, 'duration_min', e.duration_min,
    'started_at', at_row.started_at, 'deadline', dl, 'server_now', now(), 'seconds_left', greatest(0, extract(epoch from dl - now()))::int,
    'draft_version', 0, 'shuffle_opts', e.shuffle_opts, 'floor_zero', e.floor_zero, 'neg_mark', e.neg_mark, 'exam_type', e.exam_type,
    'questions', (select jsonb_agg(jsonb_build_object('id', q.id, 'q', q.q, 'options', q.options)
                    order by coalesce(array_position(v_order, q.id), 999999), q.pos, q.id)
                  from mcq_questions q where q.exam_id = p_exam));
end $$;

revoke all on function public.start_exam(uuid) from public, anon;
grant execute on function public.start_exam(uuid) to authenticated;

-- 9) M-01 + Permanent Answer Lock: save_exam_progress() with monotonic draft_version & immutable locked answers
drop function if exists public.save_exam_progress(uuid, jsonb);
create or replace function public.save_exam_progress(p_attempt uuid, p_answers jsonb, p_version bigint default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a mcq_attempts; e mcq_exams; v_merged jsonb; v_next bigint;
begin
  if not public.is_onboarded() then
    return jsonb_build_object('ok', false, 'code', 'profile_incomplete');
  end if;
  select * into a from mcq_attempts where id = p_attempt and user_id = auth.uid() and submitted_at is null for update;
  if not found then return jsonb_build_object('ok', false, 'code', 'closed'); end if;
  select * into e from mcq_exams where id = a.exam_id;
  if (e.exam_type = 'live' and e.live_state = 'ended') or now() > mcq_deadline(e, a) then
    return jsonb_build_object('ok', false, 'code', 'ended');
  end if;
  if jsonb_typeof(p_answers) <> 'object' or octet_length(p_answers::text) > 20000 then
    return jsonb_build_object('ok', false, 'code', 'bad');
  end if;
  if p_version is not null and p_version <= coalesce(a.draft_version, 0) then
    return jsonb_build_object('ok', false, 'code', 'stale_draft', 'draft_version', coalesce(a.draft_version, 0));
  end if;
  -- Permanent answer locking: existing keys in a.draft can NEVER be overwritten or removed
  v_merged := coalesce(p_answers, '{}'::jsonb) || coalesce(a.draft, '{}'::jsonb);
  v_next := coalesce(p_version, coalesce(a.draft_version, 0) + 1);
  update mcq_attempts set draft = v_merged, draft_version = v_next where id = p_attempt;
  return jsonb_build_object('ok', true, 'draft_version', v_next);
end $$;

revoke all on function public.save_exam_progress(uuid, jsonb, bigint) from public, anon;
grant execute on function public.save_exam_progress(uuid, jsonb, bigint) to authenticated;

-- 10) M-02 + Permanent Answer Lock: atomic log_exam_warning() accepting latest p_answers & p_version
drop function if exists public.log_exam_warning(uuid);
create or replace function public.log_exam_warning(p_attempt uuid, p_answers jsonb default null, p_version bigint default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare w int; a mcq_attempts; e mcq_exams; r record; s numeric; v_merged jsonb; v_next bigint;
begin
  select * into a from mcq_attempts where id = p_attempt and user_id = auth.uid() and submitted_at is null for update;
  if not found then return jsonb_build_object('ok', false); end if;

  v_merged := coalesce(a.draft, '{}'::jsonb);
  v_next := coalesce(a.draft_version, 0);
  if p_answers is not null and jsonb_typeof(p_answers) = 'object' and octet_length(p_answers::text) <= 20000 then
    if p_version is null or p_version > v_next then
      v_merged := p_answers || v_merged;
      v_next := coalesce(p_version, v_next + 1);
    end if;
  end if;

  w := coalesce(a.warns, 0) + 1;
  update mcq_attempts set warns = w, flagged = (w >= 3), draft = v_merged, draft_version = v_next
    where id = a.id;

  if w >= 3 then
    select * into e from mcq_exams where id = a.exam_id;
    select * into r from mcq_grade(e.id, v_merged);
    s := mcq_score(e, r.correct, r.wrong);
    update mcq_attempts set
      submitted_at = now(), answers = v_merged,
      score = s, correct = r.correct, wrong = r.wrong, skipped = r.skipped, total = r.total,
      seconds = greatest(0, extract(epoch from now() - a.started_at))::int,
      auto_closed = true
      where id = a.id and submitted_at is null;
  end if;
  return jsonb_build_object('ok', true, 'warns', w, 'auto_submitted', (w >= 3), 'draft_version', v_next);
end $$;

revoke all on function public.log_exam_warning(uuid, jsonb, bigint) from public, anon;
grant execute on function public.log_exam_warning(uuid, jsonb, bigint) to authenticated;

-- 11) Update submit_exam() with is_onboarded() and permanent server-side answer locking
create or replace function public.submit_exam(p_attempt uuid, p_answers jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a mcq_attempts; e mcq_exams; r record; s numeric; late boolean; v_final jsonb;
begin
  if not public.is_onboarded() then
    return jsonb_build_object('ok', false, 'code', 'profile_incomplete', 'msg', 'প্রোফাইল সম্পূর্ণ করার পর পরীক্ষা দিতে পারবেন');
  end if;
  select * into a from mcq_attempts where id = p_attempt and user_id = auth.uid() and submitted_at is null for update;
  if not found then return jsonb_build_object('ok', false, 'msg', 'চেষ্টা পাওয়া যায়নি'); end if;
  select * into e from mcq_exams where id = a.exam_id;
  late := now() > mcq_deadline(e, a);
  -- 3 s grace for network latency; beyond it only the already-saved draft is graded
  if now() > mcq_deadline(e, a) + interval '3 seconds' then
    v_final := coalesce(a.draft, '{}'::jsonb);
  else
    -- Permanent answer locking: locked answers in a.draft cannot be altered even on final submit
    v_final := (case when jsonb_typeof(p_answers) = 'object' then p_answers else '{}'::jsonb end) || coalesce(a.draft, '{}'::jsonb);
  end if;
  select * into r from mcq_grade(e.id, v_final);
  s := mcq_score(e, r.correct, r.wrong);
  update mcq_attempts set submitted_at = now(), answers = v_final,
    score = s, correct = r.correct, wrong = r.wrong, skipped = r.skipped, total = r.total,
    seconds = least(extract(epoch from now() - started_at), e.duration_min * 60)::int where id = p_attempt;
  return jsonb_build_object('ok', true, 'score', s, 'correct', r.correct, 'wrong', r.wrong, 'skipped', r.skipped,
    'total', r.total, 'late', late);
end $$;

revoke all on function public.submit_exam(uuid, jsonb) from public, anon;
grant execute on function public.submit_exam(uuid, jsonb) to authenticated;

-- 12) Update exam_review() with is_onboarded()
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
  window_over := (e.ends_at is not null and e.ends_at < now()) or (e.exam_type = 'live' and e.live_state = 'ended');
  allowed := case e.review_mode
    when 'never'        then false
    when 'after_submit' then used >= e.max_attempts or window_over
    else window_over or (e.ends_at is null and e.exam_type <> 'live' and used >= e.max_attempts)
  end;
  if not allowed then return jsonb_build_object('ok', true, 'available', false); end if;
  return jsonb_build_object('ok', true, 'available', true, 'items',
    coalesce((select jsonb_agg(jsonb_build_object(
      'id', q.id, 'q', q.q, 'options', q.options, 'correct', k.correct,
      'explanation', k.explanation, 'topic', q.topic,
      'given', case when a.answers ? q.id::text then (a.answers->>(q.id::text))::int else null end)
      order by coalesce(array_position(a.question_order, q.id), 999999), q.pos, q.id)
      from mcq_questions q join mcq_answer_keys k on k.question_id = q.id where q.exam_id = e.id), '[]'::jsonb));
end $$;

revoke all on function public.exam_review(uuid) from public, anon;
grant execute on function public.exam_review(uuid) to authenticated;
