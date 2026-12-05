-- ============================================================
-- Step 56: ExamPulse MCQ Upgrade (Bangladesh Board 3-Pattern Engine,
--   Per-Question Marks/Negative Override, Admin Simulator Preview,
--   Exam Duplication, Bulk Question Actions, Weighted Grading & Portal Settings)
-- Idempotent / safe to re-run AFTER step55.
-- ============================================================

-- 1) Additive schema columns & constraints ------------------------------------------------------
alter table public.mcq_exams
  add column if not exists qtype_mode text not null default 'mixed';

alter table public.mcq_exams drop constraint if exists mcq_exams_qtype_mode_chk;
alter table public.mcq_exams add constraint mcq_exams_qtype_mode_chk
  check (qtype_mode in ('mixed', 'simple', 'poly', 'stem')) not valid;

alter table public.mcq_questions
  add column if not exists qtype    text    not null default 'simple',
  add column if not exists stem     text,
  add column if not exists stmts    jsonb   not null default '[]'::jsonb,
  add column if not exists marks    numeric not null default 1,
  add column if not exists neg_mark numeric;

alter table public.mcq_questions drop constraint if exists mcq_questions_ep_chk;
alter table public.mcq_questions add constraint mcq_questions_ep_chk check (
  qtype in ('simple', 'poly', 'stem')
  and jsonb_typeof(stmts) = 'array'
  and marks >= 0.25 and marks <= 100
  and (neg_mark is null or (neg_mark >= 0 and neg_mark <= 50))
) not valid;

alter table public.mcq_attempts
  add column if not exists max_score numeric;

-- Default portal settings row (readable via get_public_site() settings.mcq_portal)
insert into public.site_settings (key, value)
values (
  'pub.mcq_portal',
  jsonb_build_object(
    'name', 'Shafik Math Care — ExamPulse',
    'notice', 'সব বোর্ড ও ভর্তি পরীক্ষার বহুনির্বাচনি (ক, খ, গ, ঘ) প্রশ্নের সমাধান পরীক্ষা শেষে দেখা যাবে।',
    'tab_limit', 3,
    'instant_result', false,
    'require_roll', false
  )
)
on conflict (key) do nothing;

-- 2) Internal helpers (NOT granted to API roles) -----------------------------------------------
create or replace function public.mcq_portal_tab_limit() returns int
language sql stable security definer set search_path = public as $$
  select least(10, greatest(1, coalesce((
    select (value ->> 'tab_limit')::int
    from public.site_settings
    where key = 'pub.mcq_portal' and (value ->> 'tab_limit') ~ '^[0-9]{1,2}$'
  ), 3)));
$$;

create or replace function public.mcq_grade_full(p_exam public.mcq_exams, p_answers jsonb)
returns table(score numeric, max_score numeric, correct int, wrong int, skipped int, total int)
language plpgsql stable set search_path = public as $$
declare
  rec record;
  g text;
  v_ans jsonb := case when jsonb_typeof(p_answers) = 'object' then p_answers else '{}'::jsonb end;
  v_raw numeric := 0;
  v_max numeric := 0;
  v_m   numeric := 1;
  v_neg numeric := 0;
  v_c   int := 0;
  v_w   int := 0;
  v_tot int := 0;
  v_sc  numeric := 0;
begin
  for rec in
    select q.id, k.correct as ans, jsonb_array_length(q.options) as nopt,
           coalesce(q.marks, 1) as q_marks,
           q.neg_mark as q_neg
    from public.mcq_questions q
    join public.mcq_answer_keys k on k.question_id = q.id
    where q.exam_id = p_exam.id
  loop
    v_tot := v_tot + 1;
    v_m := greatest(0.25, coalesce(rec.q_marks, 1));
    v_neg := greatest(0, coalesce(rec.q_neg, p_exam.neg_mark, 0));
    v_max := v_max + v_m;
    g := v_ans ->> rec.id::text;
    if g is not null and g ~ '^[0-9]{1,2}$' and g::int < rec.nopt then
      if g::int = rec.ans then
        v_c := v_c + 1;
        v_raw := v_raw + v_m;
      else
        v_w := v_w + 1;
        v_raw := v_raw - v_neg;
      end if;
    end if;
  end loop;
  v_sc := case when coalesce(p_exam.floor_zero, false) then greatest(0, v_raw) else v_raw end;
  return query select round(v_sc, 4), round(v_max, 4), v_c, v_w, v_tot - v_c - v_w, v_tot;
end $$;

create or replace function public.mcq_finalize_stale(p_exam uuid) returns int
language plpgsql security definer set search_path = public as $$
declare e public.mcq_exams; a public.mcq_attempts; r record; n int := 0; v_clean jsonb;
begin
  select * into e from public.mcq_exams where id = p_exam;
  if not found then return 0; end if;
  for a in select * from public.mcq_attempts where exam_id = p_exam and submitted_at is null for update skip locked loop
    if now() > public.mcq_deadline(e, a) + interval '30 seconds' then
      v_clean := public.mcq_clean_answers(p_exam, coalesce(a.draft, '{}'::jsonb));
      select * into r from public.mcq_grade_full(e, v_clean);
      update public.mcq_attempts set
        submitted_at = public.mcq_deadline(e, a),
        answers = v_clean,
        score = r.score, max_score = r.max_score,
        correct = r.correct, wrong = r.wrong, skipped = r.skipped, total = r.total,
        seconds = least(greatest(0, extract(epoch from public.mcq_deadline(e, a) - a.started_at)), e.duration_min * 60)::int,
        auto_closed = true
      where id = a.id;
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

revoke all on function public.mcq_portal_tab_limit(),
  public.mcq_grade_full(public.mcq_exams, jsonb),
  public.mcq_finalize_stale(uuid) from public, anon, authenticated;

-- 3) Student RPC upgrades (qtype, stem, stmts, marks, neg_mark, dynamic tab_limit, max_score) ---
create or replace function public.get_mcq_catalog()
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_limit int; v_portal jsonb;
begin
  if auth.uid() is null or not public.is_onboarded() or public.is_student_blocked() then
    return '[]'::jsonb;
  end if;
  v_limit := public.mcq_portal_tab_limit();
  select value into v_portal from public.site_settings where key = 'pub.mcq_portal';
  perform public.mcq_finalize_stale(x.exam_id)
    from (select distinct a.exam_id from public.mcq_attempts a where a.user_id = auth.uid() and a.submitted_at is null) x;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', e.id, 'title', e.title, 'audience', e.audience, 'course_id', e.course_id, 'course_title', c.title,
      'class_name', e.class_name, 'subject', e.subject, 'topic', e.topic, 'qtype_mode', e.qtype_mode,
      'exam_type', 'scheduled', 'duration_min', e.duration_min, 'max_attempts', e.max_attempts, 'neg_mark', e.neg_mark,
      'starts_at', e.starts_at, 'ends_at', e.ends_at, 'pre_minutes', e.pre_minutes, 'live_state', 'idle',
      'tab_limit', v_limit,
      'portal_notice', v_portal ->> 'notice',
      'state', st.state,
      'seconds_to_start', case when st.state = 'upcoming' then ceil(extract(epoch from e.starts_at - now()))::int end,
      'seconds_to_end',   case when st.state = 'open'     then floor(extract(epoch from e.ends_at - now()))::int end,
      'questions', (select count(*) from public.mcq_questions q where q.exam_id = e.id),
      'total_marks', coalesce((select round(sum(coalesce(q.marks, 1)), 2) from public.mcq_questions q where q.exam_id = e.id), 0),
      'my_attempts', cnt.n,
      'in_progress', oa.id,
      'my_last', case when la.id is null then null else jsonb_build_object(
          'attempt', la.id, 'score', la.score, 'max_score', coalesce(la.max_score, la.total::numeric),
          'correct', la.correct, 'wrong', la.wrong, 'skipped', la.skipped, 'total', la.total,
          'submitted_at', la.submitted_at) end,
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
    left join lateral (select a.id, a.score, a.max_score, a.correct, a.wrong, a.skipped, a.total, a.submitted_at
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

create or replace function public.start_exam(p_exam uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e public.mcq_exams; n int; me uuid := auth.uid(); dl timestamptz; at_row public.mcq_attempts;
        v_order uuid[]; v_limit int;
begin
  if me is null then return jsonb_build_object('ok', false, 'code', 'auth', 'msg', 'লগইন করুন'); end if;
  if not public.is_onboarded() then
    return jsonb_build_object('ok', false, 'code', 'profile_incomplete', 'msg', 'প্রোফাইল সম্পূর্ণ করার পর পরীক্ষা দিতে পারবেন');
  end if;
  if public.is_student_blocked() then
    return jsonb_build_object('ok', false, 'code', 'blocked', 'msg', 'অ্যাকাউন্ট ব্লক করা আছে');
  end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text || p_exam::text, 0));

  select * into e from public.mcq_exams where id = p_exam and published;
  if not found then return jsonb_build_object('ok', false, 'code', 'closed', 'msg', 'পরীক্ষা চালু নেই'); end if;

  if not public.mcq_exam_access(e, me) then
    if e.audience = 'course' then
      return jsonb_build_object('ok', false, 'code', 'not_enrolled', 'msg', 'এই পরীক্ষাটি শুধু কোর্সে ভর্তি শিক্ষার্থীদের জন্য');
    end if;
    return jsonb_build_object('ok', false, 'code', 'class_mismatch', 'msg', 'এই পরীক্ষাটি আপনার ক্লাসের জন্য নয়');
  end if;

  if e.starts_at is null or e.ends_at is null then
    return jsonb_build_object('ok', false, 'code', 'not_scheduled', 'msg', 'পরীক্ষার সময় এখনো নির্ধারিত হয়নি');
  end if;

  v_limit := public.mcq_portal_tab_limit();
  perform public.mcq_finalize_stale(p_exam);

  select * into at_row from public.mcq_attempts
    where exam_id = p_exam and user_id = me and submitted_at is null order by started_at desc limit 1;
  if found then
    dl := public.mcq_deadline(e, at_row);
    return jsonb_build_object('ok', true, 'resumed', true, 'attempt', at_row.id, 'title', e.title,
      'duration_min', e.duration_min, 'started_at', at_row.started_at, 'deadline', dl, 'server_now', now(),
      'seconds_left', greatest(0, extract(epoch from dl - now()))::int,
      'late_join', dl < at_row.started_at + make_interval(mins => e.duration_min),
      'draft', coalesce(at_row.draft, '{}'::jsonb), 'draft_version', coalesce(at_row.draft_version, 0),
      'shuffle_opts', e.shuffle_opts, 'floor_zero', e.floor_zero, 'neg_mark', e.neg_mark,
      'qtype_mode', e.qtype_mode, 'tab_limit', v_limit, 'exam_type', 'scheduled',
      'questions', (select jsonb_agg(jsonb_build_object(
                        'id', q.id, 'q', q.q, 'options', q.options,
                        'qtype', q.qtype, 'stem', q.stem, 'stmts', q.stmts,
                        'marks', q.marks, 'neg_mark', q.neg_mark)
                      order by coalesce(array_position(at_row.question_order, q.id), 999999), q.pos, q.id)
                    from public.mcq_questions q where q.exam_id = p_exam));
  end if;

  if e.starts_at > now() then
    return jsonb_build_object('ok', false, 'code', 'not_started', 'title', e.title, 'starts_at', e.starts_at,
      'ends_at', e.ends_at, 'duration_min', e.duration_min, 'pre_minutes', e.pre_minutes, 'server_now', now(),
      'seconds_to_start', ceil(extract(epoch from e.starts_at - now()))::int, 'msg', 'পরীক্ষা এখনো শুরু হয়নি');
  end if;
  if e.ends_at <= now() then
    return jsonb_build_object('ok', false, 'code', 'ended', 'msg', 'এই পরীক্ষার সময় শেষ হয়ে গেছে');
  end if;

  select count(*) into n from public.mcq_attempts where exam_id = p_exam and user_id = me;
  if n >= e.max_attempts then return jsonb_build_object('ok', false, 'code', 'limit', 'msg', 'চেষ্টার লিমিট শেষ'); end if;
  if not exists (select 1 from public.mcq_questions where exam_id = p_exam) then
    return jsonb_build_object('ok', false, 'code', 'empty', 'msg', 'এই পরীক্ষায় কোনো প্রশ্ন নেই');
  end if;

  select array_agg(q.id order by case when e.shuffle_q then random() end, q.pos, q.id)
    into v_order from public.mcq_questions q where q.exam_id = p_exam;

  insert into public.mcq_attempts(exam_id, user_id, question_order, draft_version)
    values (p_exam, me, v_order, 0) returning * into at_row;
  dl := public.mcq_deadline(e, at_row);
  return jsonb_build_object('ok', true, 'resumed', false, 'attempt', at_row.id, 'title', e.title,
    'duration_min', e.duration_min, 'started_at', at_row.started_at, 'deadline', dl, 'server_now', now(),
    'seconds_left', greatest(0, extract(epoch from dl - now()))::int,
    'late_join', dl < at_row.started_at + make_interval(mins => e.duration_min),
    'draft_version', 0, 'shuffle_opts', e.shuffle_opts, 'floor_zero', e.floor_zero, 'neg_mark', e.neg_mark,
    'qtype_mode', e.qtype_mode, 'tab_limit', v_limit, 'exam_type', 'scheduled',
    'questions', (select jsonb_agg(jsonb_build_object(
                      'id', q.id, 'q', q.q, 'options', q.options,
                      'qtype', q.qtype, 'stem', q.stem, 'stmts', q.stmts,
                      'marks', q.marks, 'neg_mark', q.neg_mark)
                    order by coalesce(array_position(v_order, q.id), 999999), q.pos, q.id)
                  from public.mcq_questions q where q.exam_id = p_exam));
end $$;
revoke all on function public.start_exam(uuid) from public, anon;
grant execute on function public.start_exam(uuid) to authenticated;

create or replace function public.submit_exam(p_attempt uuid, p_answers jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare a public.mcq_attempts; e public.mcq_exams; r record; late boolean; v_final jsonb;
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
  select * into a from public.mcq_attempts where id = p_attempt and user_id = auth.uid() and submitted_at is null for update;
  if not found then
    select * into a from public.mcq_attempts where id = p_attempt and user_id = auth.uid() and submitted_at is not null;
    if found then
      return jsonb_build_object('ok', true, 'already', true, 'score', a.score,
        'max_score', coalesce(a.max_score, a.total::numeric), 'correct', a.correct, 'wrong', a.wrong,
        'skipped', a.skipped, 'total', a.total, 'late', false);
    end if;
    return jsonb_build_object('ok', false, 'msg', 'চেষ্টা পাওয়া যায়নি');
  end if;
  select * into e from public.mcq_exams where id = a.exam_id;
  late := now() > public.mcq_deadline(e, a);
  if now() > public.mcq_deadline(e, a) + interval '3 seconds' then
    v_final := public.mcq_clean_answers(a.exam_id, coalesce(a.draft, '{}'::jsonb));
  else
    v_final := public.mcq_clean_answers(a.exam_id, case when jsonb_typeof(p_answers) = 'object' then p_answers else '{}'::jsonb end)
               || public.mcq_clean_answers(a.exam_id, coalesce(a.draft, '{}'::jsonb));
  end if;
  select * into r from public.mcq_grade_full(e, v_final);
  update public.mcq_attempts set submitted_at = now(), answers = v_final,
    score = r.score, max_score = r.max_score, correct = r.correct, wrong = r.wrong, skipped = r.skipped, total = r.total,
    seconds = least(greatest(0, extract(epoch from now() - started_at)), e.duration_min * 60)::int
    where id = p_attempt;
  return jsonb_build_object('ok', true, 'score', r.score, 'max_score', r.max_score, 'correct', r.correct, 'wrong', r.wrong,
    'skipped', r.skipped, 'total', r.total, 'late', late);
end $$;
revoke all on function public.submit_exam(uuid, jsonb) from public, anon;
grant execute on function public.submit_exam(uuid, jsonb) to authenticated;

create or replace function public.log_exam_warning(p_attempt uuid, p_answers jsonb default null::jsonb, p_version bigint default null::bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare w int; a public.mcq_attempts; e public.mcq_exams; r record; v_merged jsonb; v_next bigint; v_dl timestamptz; v_limit int;
begin
  if not public.is_onboarded() then
    return jsonb_build_object('ok', false, 'code', 'profile_incomplete');
  end if;
  if public.is_student_blocked() then
    return jsonb_build_object('ok', false, 'code', 'blocked');
  end if;
  select * into a from public.mcq_attempts where id = p_attempt and user_id = auth.uid() and submitted_at is null for update;
  if not found then return jsonb_build_object('ok', false, 'code', 'closed'); end if;
  select * into e from public.mcq_exams where id = a.exam_id;
  v_dl := public.mcq_deadline(e, a);
  v_limit := public.mcq_portal_tab_limit();

  if (e.exam_type = 'live' and e.live_state = 'ended') or now() > v_dl + interval '3 seconds' then
    v_merged := public.mcq_clean_answers(a.exam_id, coalesce(a.draft, '{}'::jsonb));
    select * into r from public.mcq_grade_full(e, v_merged);
    update public.mcq_attempts set
      submitted_at = least(now(), v_dl), answers = v_merged,
      score = r.score, max_score = r.max_score, correct = r.correct, wrong = r.wrong, skipped = r.skipped, total = r.total,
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
  update public.mcq_attempts set warns = w, flagged = (w >= v_limit), draft = v_merged, draft_version = v_next
    where id = a.id;

  if w >= v_limit then
    select * into r from public.mcq_grade_full(e, v_merged);
    update public.mcq_attempts set
      submitted_at = now(), answers = v_merged,
      score = r.score, max_score = r.max_score, correct = r.correct, wrong = r.wrong, skipped = r.skipped, total = r.total,
      seconds = least(greatest(0, extract(epoch from now() - a.started_at)), e.duration_min * 60)::int,
      auto_closed = true
      where id = a.id and submitted_at is null;
  end if;
  return jsonb_build_object('ok', true, 'warns', w, 'limit', v_limit, 'auto_submitted', (w >= v_limit), 'draft_version', v_next);
end $$;
revoke all on function public.log_exam_warning(uuid, jsonb, bigint) from public, anon;
grant execute on function public.log_exam_warning(uuid, jsonb, bigint) to authenticated;

create or replace function public.exam_review(p_attempt uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a public.mcq_attempts; e public.mcq_exams; used int; allowed boolean; window_over boolean;
begin
  if not public.is_onboarded() then
    return jsonb_build_object('ok', false, 'msg', 'প্রোফাইল সম্পূর্ণ করুন');
  end if;
  if public.is_student_blocked() then
    return jsonb_build_object('ok', false, 'msg', 'অ্যাকাউন্ট ব্লক করা আছে');
  end if;
  select * into a from public.mcq_attempts where id = p_attempt and user_id = auth.uid() and submitted_at is not null;
  if not found then return jsonb_build_object('ok', false, 'msg', 'ফলাফল পাওয়া যায়নি'); end if;
  select * into e from public.mcq_exams where id = a.exam_id;
  select count(*) into used from public.mcq_attempts where exam_id = e.id and user_id = a.user_id;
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
    'score', a.score, 'max_score', coalesce(a.max_score, a.total::numeric),
    'correct', a.correct, 'wrong', a.wrong, 'skipped', a.skipped, 'total', a.total,
    'items', coalesce((select jsonb_agg(jsonb_build_object(
      'id', q.id, 'q', q.q, 'options', q.options, 'correct', k.correct,
      'qtype', q.qtype, 'stem', q.stem, 'stmts', q.stmts, 'marks', q.marks, 'neg_mark', q.neg_mark,
      'explanation', q.explanation, 'topic', q.topic,
      'given', case when (a.answers ->> q.id::text) ~ '^[0-9]{1,2}$' then (a.answers ->> q.id::text)::int end)
      order by coalesce(array_position(a.question_order, q.id), 999999), q.pos, q.id)
      from public.mcq_questions q join public.mcq_answer_keys k on k.question_id = q.id where q.exam_id = e.id), '[]'::jsonb));
end $$;
revoke all on function public.exam_review(uuid) from public, anon;
grant execute on function public.exam_review(uuid) to authenticated;

-- 4) Admin RPC upgrades ------------------------------------------------------------------------
create or replace function public.admin_exam_list() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_portal jsonb;
begin
  if not public.has_role(array['admin', 'editor', 'support']) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select value into v_portal from public.site_settings where key = 'pub.mcq_portal';
  return jsonb_build_object(
    'ep_v2', true,
    'server_now', now(),
    'portal', coalesce(v_portal, '{}'::jsonb),
    'exams', coalesce((
      select jsonb_agg(to_jsonb(e) || jsonb_build_object(
        'status', public.mcq_exam_status(e),
        'question_count', (select count(*) from public.mcq_questions q where q.exam_id = e.id),
        'total_marks', coalesce((select round(sum(coalesce(q.marks, 1)), 2) from public.mcq_questions q where q.exam_id = e.id), 0),
        'qtypes', jsonb_build_object(
          'simple', (select count(*) from public.mcq_questions q where q.exam_id = e.id and q.qtype = 'simple'),
          'poly',   (select count(*) from public.mcq_questions q where q.exam_id = e.id and q.qtype = 'poly'),
          'stem',   (select count(*) from public.mcq_questions q where q.exam_id = e.id and q.qtype = 'stem')
        ),
        'submitted_count', (select count(*) from public.mcq_attempts a where a.exam_id = e.id and a.submitted_at is not null),
        'course_title', (select c.title from public.courses c where c.id = e.course_id))
        order by e.created_at desc)
      from public.mcq_exams e), '[]'::jsonb),
    'courses', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'status', c.status) order by c.sort, c.title)
      from public.courses c), '[]'::jsonb)
  );
end $$;
revoke all on function public.admin_exam_list() from public, anon;
grant execute on function public.admin_exam_list() to authenticated;

drop function if exists public.admin_save_question(uuid, uuid, text, jsonb, int, text, text, int);
create or replace function public.admin_save_question(
  p_exam uuid,
  p_id uuid,
  p_q text,
  p_options jsonb,
  p_correct int,
  p_explanation text default null,
  p_topic text default null,
  p_pos int default null,
  p_qtype text default 'simple',
  p_stem text default null,
  p_stmts jsonb default '[]'::jsonb,
  p_marks numeric default 1,
  p_neg_mark numeric default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  qid uuid := p_id;
  pos_ int := p_pos;
  v_qt text := coalesce(nullif(btrim(p_qtype), ''), 'simple');
  v_stmts jsonb := case when jsonb_typeof(p_stmts) = 'array' then p_stmts else '[]'::jsonb end;
  v_marks numeric := greatest(0.25, least(100, coalesce(p_marks, 1)));
  v_neg numeric := case when p_neg_mark is null then null else greatest(0, least(50, p_neg_mark)) end;
begin
  perform public.mcq_require_admin();
  if v_qt not in ('simple', 'poly', 'stem') then raise exception 'invalid question pattern'; end if;
  if p_q is null or btrim(p_q) = '' then raise exception 'question text is required'; end if;
  if v_qt = 'stem' and nullif(btrim(coalesce(p_stem, '')), '') is null then
    raise exception 'stem text is required for উদ্দীপক প্রশ্ন';
  end if;
  if v_qt = 'poly' and jsonb_array_length(v_stmts) < 2 then
    raise exception 'বহুপদী প্রশ্নে বিবৃতি আবশ্যক';
  end if;
  if jsonb_typeof(p_options) <> 'array' or jsonb_array_length(p_options) not between 2 and 6 then
    raise exception 'a question needs 2 to 6 options';
  end if;
  if p_correct is null or p_correct < 0 or p_correct >= jsonb_array_length(p_options) then
    raise exception 'choose the correct option';
  end if;
  if not exists (select 1 from public.mcq_exams where id = p_exam) then raise exception 'exam not found'; end if;

  if qid is null then
    select coalesce(max(pos), 0) + 1 into pos_ from public.mcq_questions where exam_id = p_exam;
    insert into public.mcq_questions(exam_id, pos, q, options, explanation, topic, qtype, stem, stmts, marks, neg_mark)
      values (
        p_exam, coalesce(p_pos, pos_), btrim(p_q), p_options,
        nullif(btrim(p_explanation), ''), nullif(btrim(p_topic), ''),
        v_qt,
        case when v_qt = 'stem' then nullif(btrim(p_stem), '') else null end,
        case when v_qt = 'poly' then v_stmts else '[]'::jsonb end,
        v_marks, v_neg
      )
      returning id into qid;
  else
    update public.mcq_questions set
      q = btrim(p_q), options = p_options,
      explanation = nullif(btrim(p_explanation), ''), topic = nullif(btrim(p_topic), ''),
      pos = coalesce(p_pos, pos),
      qtype = v_qt,
      stem = case when v_qt = 'stem' then nullif(btrim(p_stem), '') else null end,
      stmts = case when v_qt = 'poly' then v_stmts else '[]'::jsonb end,
      marks = v_marks,
      neg_mark = v_neg
    where id = qid and exam_id = p_exam;
    if not found then raise exception 'question not found in this exam'; end if;
  end if;

  insert into public.mcq_answer_keys(question_id, correct) values (qid, p_correct)
    on conflict (question_id) do update set correct = excluded.correct;
  return qid;
end $$;
revoke all on function public.admin_save_question(uuid, uuid, text, jsonb, int, text, text, int, text, text, jsonb, numeric, numeric) from public, anon;
grant execute on function public.admin_save_question(uuid, uuid, text, jsonb, int, text, text, int, text, text, jsonb, numeric, numeric) to authenticated;

create or replace function public.admin_import_questions(p_exam uuid, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb; i int := 0; base int; qid uuid; v_neg numeric;
begin
  perform public.mcq_require_admin();
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then raise exception 'no rows to import'; end if;
  if jsonb_array_length(p_rows) > 1000 then raise exception 'at most 1000 questions per import'; end if;
  if not exists (select 1 from public.mcq_exams where id = p_exam) then raise exception 'exam not found'; end if;
  select coalesce(max(pos), 0) into base from public.mcq_questions where exam_id = p_exam;
  for r in select * from jsonb_array_elements(p_rows) loop
    i := i + 1;
    begin
      v_neg := case when r ? 'neg_mark' and nullif(btrim(coalesce(r ->> 'neg_mark', '')), '') is not null
                    then (r ->> 'neg_mark')::numeric else null end;
      qid := public.admin_save_question(
        p_exam, null,
        r ->> 'q', r -> 'options', (r ->> 'correct')::int,
        r ->> 'explanation', r ->> 'topic', base + i,
        coalesce(nullif(r ->> 'qtype', ''), 'simple'),
        r ->> 'stem',
        coalesce(r -> 'stmts', '[]'::jsonb),
        coalesce(nullif(r ->> 'marks', '')::numeric, 1),
        v_neg
      );
    exception when others then
      raise exception 'row %: %', i, sqlerrm;
    end;
  end loop;
  return jsonb_build_object('ok', true, 'imported', i);
end $$;
revoke all on function public.admin_import_questions(uuid, jsonb) from public, anon;
grant execute on function public.admin_import_questions(uuid, jsonb) to authenticated;

drop function if exists public.admin_exam_results(uuid);
create or replace function public.admin_exam_results(p_exam uuid) returns table(
  attempt_id uuid, user_id uuid, name text, email text, class_name text, roll text,
  score numeric, correct int, wrong int, skipped int, total int, seconds int, warns int, flagged boolean,
  auto_closed boolean, submitted_at timestamptz, max_score numeric)
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role(array['admin', 'editor', 'support']) then raise exception 'not allowed' using errcode = '42501'; end if;
  perform public.mcq_finalize_stale(p_exam);
  return query
    select a.id, a.user_id, p.name, p.email, f.class_name, f.roll, a.score, a.correct, a.wrong, a.skipped, a.total,
           a.seconds, a.warns, a.flagged, a.auto_closed, a.submitted_at, coalesce(a.max_score, a.total::numeric)
    from public.mcq_attempts a
    left join public.profiles p on p.id = a.user_id
    left join public.student_flags f on f.user_id = a.user_id
    where a.exam_id = p_exam and a.submitted_at is not null
    order by a.score desc nulls last, a.seconds;
end $$;
revoke all on function public.admin_exam_results(uuid) from public, anon;
grant execute on function public.admin_exam_results(uuid) to authenticated;

create or replace function public.admin_regrade_exam(p_exam uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e public.mcq_exams; a public.mcq_attempts; r record; changed int := 0; total_n int := 0; v_clean jsonb;
begin
  perform public.mcq_require_admin();
  select * into e from public.mcq_exams where id = p_exam;
  if not found then raise exception 'exam not found'; end if;
  for a in select * from public.mcq_attempts where exam_id = p_exam and submitted_at is not null for update loop
    total_n := total_n + 1;
    v_clean := public.mcq_clean_answers(p_exam, coalesce(a.answers, '{}'::jsonb));
    select * into r from public.mcq_grade_full(e, v_clean);
    if r.score is distinct from a.score or r.correct is distinct from a.correct or r.max_score is distinct from a.max_score then
      changed := changed + 1;
    end if;
    update public.mcq_attempts set
      score = r.score, max_score = r.max_score,
      correct = r.correct, wrong = r.wrong, skipped = r.skipped, total = r.total
    where id = a.id;
  end loop;
  return jsonb_build_object('ok', true, 'attempts', total_n, 'changed', changed);
end $$;
revoke all on function public.admin_regrade_exam(uuid) from public, anon;
grant execute on function public.admin_regrade_exam(uuid) to authenticated;

create or replace function public.admin_duplicate_exam(p_exam uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare src public.mcq_exams; new_id uuid; q_row record; new_qid uuid; n int := 0;
begin
  perform public.mcq_require_admin();
  select * into src from public.mcq_exams where id = p_exam;
  if not found then raise exception 'exam not found'; end if;
  insert into public.mcq_exams(
    title, audience, course_id, class_name, subject, topic, qtype_mode,
    duration_min, max_attempts, neg_mark, pre_minutes, review_mode,
    shuffle_q, shuffle_opts, floor_zero, published, starts_at, ends_at
  ) values (
    left(src.title, 180) || ' (কপি)', src.audience, src.course_id, src.class_name, src.subject, src.topic, src.qtype_mode,
    src.duration_min, src.max_attempts, src.neg_mark, src.pre_minutes, src.review_mode,
    src.shuffle_q, src.shuffle_opts, src.floor_zero, false, null, null
  ) returning id into new_id;

  for q_row in
    select q.*, k.correct
    from public.mcq_questions q
    join public.mcq_answer_keys k on k.question_id = q.id
    where q.exam_id = p_exam
    order by q.pos, q.id
  loop
    insert into public.mcq_questions(exam_id, pos, q, options, explanation, topic, qtype, stem, stmts, marks, neg_mark)
    values (new_id, q_row.pos, q_row.q, q_row.options, q_row.explanation, q_row.topic, q_row.qtype, q_row.stem, q_row.stmts, q_row.marks, q_row.neg_mark)
    returning id into new_qid;
    insert into public.mcq_answer_keys(question_id, correct) values (new_qid, q_row.correct);
    n := n + 1;
  end loop;
  return jsonb_build_object('ok', true, 'id', new_id, 'copied_questions', n);
end $$;
revoke all on function public.admin_duplicate_exam(uuid) from public, anon;
grant execute on function public.admin_duplicate_exam(uuid) to authenticated;

create or replace function public.admin_bulk_copy_questions(p_ids uuid[], p_target_exam uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare q_row record; base int; new_qid uuid; n int := 0;
begin
  perform public.mcq_require_admin();
  if p_ids is null or coalesce(array_length(p_ids, 1), 0) = 0 then raise exception 'কোনো প্রশ্ন নির্বাচিত নয়'; end if;
  if array_length(p_ids, 1) > 500 then raise exception 'একবারে সর্বোচ্চ ৫০০টি প্রশ্ন কপি করা যাবে'; end if;
  if not exists (select 1 from public.mcq_exams where id = p_target_exam) then raise exception 'target exam not found'; end if;
  select coalesce(max(pos), 0) into base from public.mcq_questions where exam_id = p_target_exam;

  for q_row in
    select q.*, k.correct
    from public.mcq_questions q
    join public.mcq_answer_keys k on k.question_id = q.id
    where q.id = any(p_ids)
    order by q.pos, q.id
  loop
    base := base + 1;
    insert into public.mcq_questions(exam_id, pos, q, options, explanation, topic, qtype, stem, stmts, marks, neg_mark)
    values (p_target_exam, base, q_row.q, q_row.options, q_row.explanation, q_row.topic, q_row.qtype, q_row.stem, q_row.stmts, q_row.marks, q_row.neg_mark)
    returning id into new_qid;
    insert into public.mcq_answer_keys(question_id, correct) values (new_qid, q_row.correct);
    n := n + 1;
  end loop;
  return jsonb_build_object('ok', true, 'copied', n);
end $$;
revoke all on function public.admin_bulk_copy_questions(uuid[], uuid) from public, anon;
grant execute on function public.admin_bulk_copy_questions(uuid[], uuid) to authenticated;

create or replace function public.admin_bulk_delete_questions(p_ids uuid[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare n int := 0;
begin
  perform public.mcq_require_admin();
  if p_ids is null or coalesce(array_length(p_ids, 1), 0) = 0 then raise exception 'কোনো প্রশ্ন নির্বাচিত নয়'; end if;
  if array_length(p_ids, 1) > 500 then raise exception 'একবারে সর্বোচ্চ ৫০০টি প্রশ্ন মুছা যাবে'; end if;
  if exists (
    select 1 from public.mcq_questions q
    join public.mcq_attempts a on a.exam_id = q.exam_id
    where q.id = any(p_ids) and a.submitted_at is not null
  ) then
    raise exception 'Cannot delete: one or more questions belong to an exam with submitted results';
  end if;
  delete from public.mcq_questions where id = any(p_ids);
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'deleted', n);
end $$;
revoke all on function public.admin_bulk_delete_questions(uuid[]) from public, anon;
grant execute on function public.admin_bulk_delete_questions(uuid[]) to authenticated;

create or replace function public.admin_preview_exam(p_exam uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare e public.mcq_exams;
begin
  if not public.has_role(array['admin', 'editor', 'support']) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select * into e from public.mcq_exams where id = p_exam;
  if not found then raise exception 'exam not found'; end if;
  return jsonb_build_object(
    'ok', true,
    'exam', jsonb_build_object(
      'id', e.id, 'title', e.title, 'duration_min', e.duration_min,
      'neg_mark', e.neg_mark, 'floor_zero', e.floor_zero, 'qtype_mode', e.qtype_mode
    ),
    'questions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', q.id, 'pos', q.pos, 'q', q.q, 'options', q.options, 'correct', k.correct,
        'explanation', q.explanation, 'topic', q.topic,
        'qtype', q.qtype, 'stem', q.stem, 'stmts', q.stmts, 'marks', q.marks, 'neg_mark', q.neg_mark
      ) order by q.pos, q.id)
      from public.mcq_questions q
      join public.mcq_answer_keys k on k.question_id = q.id
      where q.exam_id = p_exam
    ), '[]'::jsonb)
  );
end $$;
revoke all on function public.admin_preview_exam(uuid) from public, anon;
grant execute on function public.admin_preview_exam(uuid) to authenticated;

create or replace function public.admin_save_mcq_portal(p_portal jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_clean jsonb;
begin
  perform public.mcq_require_admin();
  if jsonb_typeof(p_portal) <> 'object' then raise exception 'invalid portal config'; end if;
  v_clean := jsonb_build_object(
    'name', left(coalesce(nullif(btrim(p_portal ->> 'name'), ''), 'Shafik Math Care — ExamPulse'), 120),
    'notice', left(coalesce(btrim(p_portal ->> 'notice'), ''), 1000),
    'tab_limit', least(10, greatest(1, coalesce(nullif(p_portal ->> 'tab_limit', '')::int, 3))),
    'instant_result', coalesce((p_portal ->> 'instant_result')::boolean, false),
    'require_roll', coalesce((p_portal ->> 'require_roll')::boolean, false)
  );
  insert into public.site_settings(key, value) values ('pub.mcq_portal', v_clean)
    on conflict (key) do update set value = excluded.value;
  return jsonb_build_object('ok', true, 'portal', v_clean);
end $$;
revoke all on function public.admin_save_mcq_portal(jsonb) from public, anon;
grant execute on function public.admin_save_mcq_portal(jsonb) to authenticated;
