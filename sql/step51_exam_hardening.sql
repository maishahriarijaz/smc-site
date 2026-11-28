-- ============================================================
-- Step 51: MCQ EXAM ENGINE HARDENING (safe, idempotent; run after step50)
-- ============================================================
-- Closes the gaps found by attack tests (sql/_tests_step51) on the live exam functions:
--  1. New exams revealed the answer key as soon as a student used up their attempts, i.e. while classmates were still
--     writing (review_mode default was 'after_submit'). The default is now 'after_end'. Exams that already exist keep
--     the mode the admin chose; an admin can still pick 'after_submit' on purpose.
--  2. An answer saved for a question could be junk (wrong key, value out of range, nested object). Because saved
--     answers are permanent, one junk value locked that question for good, so the real answer could never be saved.
--     Answers are now cleaned (only this exam's questions, only option numbers that exist) on autosave, warning-save
--     and submit, and a junk value already in a draft no longer blocks the real one.
--  3. A student whose attempt ran out without a submit (tab closed, phone died) had no result in their own list or
--     in the ranking, although the admin result page showed a score. Their catalog, results and ranking now settle
--     expired attempts first, using the saved draft.
--  4. A repeated final submit (the reply was lost) now returns the stored result instead of an error.
--  5. The ranking was readable by any eligible student mid-exam. It now needs a finished attempt or an ended window.
--  6. submit/save payloads are capped at 40,000 bytes.
-- Nothing here changes the exam screen the student sees.
-- ============================================================

alter table public.mcq_exams alter column review_mode set default 'after_end';

-- ---------- 2. answer cleaning ----------
create or replace function public.mcq_clean_answers(p_exam uuid, p_answers jsonb) returns jsonb
language sql stable set search_path = public as $$
  select coalesce(jsonb_object_agg(q.id::text, to_jsonb((p_answers ->> q.id::text)::int)), '{}'::jsonb)
  from public.mcq_questions q
  where jsonb_typeof(p_answers) = 'object'
    and q.exam_id = p_exam
    and (p_answers ->> q.id::text) ~ '^[0-9]{1,2}$'
    and (p_answers ->> q.id::text)::int < jsonb_array_length(q.options)
$$;
revoke all on function public.mcq_clean_answers(uuid, jsonb) from public, anon, authenticated;


-- autosave: clean answers; a junk value in an old draft no longer blocks the real answer
CREATE OR REPLACE FUNCTION public.save_exam_progress(p_attempt uuid, p_answers jsonb, p_version bigint DEFAULT NULL::bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  if jsonb_typeof(p_answers) <> 'object' or octet_length(p_answers::text) > 40000 then
    return jsonb_build_object('ok', false, 'code', 'bad');
  end if;
  if p_version is not null and p_version <= coalesce(a.draft_version, 0) then
    return jsonb_build_object('ok', false, 'code', 'stale_draft', 'draft_version', coalesce(a.draft_version, 0));
  end if;
  -- Permanent answer locking: existing keys in a.draft can NEVER be overwritten or removed
  v_merged := public.mcq_clean_answers(a.exam_id, p_answers) || public.mcq_clean_answers(a.exam_id, coalesce(a.draft, '{}'::jsonb));
  v_next := coalesce(p_version, coalesce(a.draft_version, 0) + 1);
  update mcq_attempts set draft = v_merged, draft_version = v_next where id = p_attempt;
  return jsonb_build_object('ok', true, 'draft_version', v_next);
end $function$;

-- submit: payload cap, cleaned answers, repeat-safe
CREATE OR REPLACE FUNCTION public.submit_exam(p_attempt uuid, p_answers jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare a mcq_attempts; e mcq_exams; r record; s numeric; late boolean; v_final jsonb;
begin
  if not public.is_onboarded() then
    return jsonb_build_object('ok', false, 'code', 'profile_incomplete', 'msg', 'প্রোফাইল সম্পূর্ণ করার পর পরীক্ষা দিতে পারবেন');
  end if;
  if jsonb_typeof(p_answers) = 'object' and octet_length(p_answers::text) > 40000 then
    return jsonb_build_object('ok', false, 'code', 'bad', 'msg', 'উত্তরের তথ্য অতিরিক্ত বড়'); end if;
  select * into a from mcq_attempts where id = p_attempt and user_id = auth.uid() and submitted_at is null for update;
  if not found then
    -- the reply to an earlier final submit may have been lost: give back the stored result
    select * into a from mcq_attempts where id = p_attempt and user_id = auth.uid() and submitted_at is not null;
    if found then
      return jsonb_build_object('ok', true, 'already', true, 'score', a.score, 'correct', a.correct, 'wrong', a.wrong,
        'skipped', a.skipped, 'total', a.total, 'late', false);
    end if;
    return jsonb_build_object('ok', false, 'msg', 'চেষ্টা পাওয়া যায়নি');
  end if;
  select * into e from mcq_exams where id = a.exam_id;
  late := now() > mcq_deadline(e, a);
  -- 3 s grace for network latency; beyond it only the already-saved draft is graded
  if now() > mcq_deadline(e, a) + interval '3 seconds' then
    v_final := coalesce(a.draft, '{}'::jsonb);
  else
    -- Permanent answer locking: locked answers in a.draft cannot be altered even on final submit
    v_final := public.mcq_clean_answers(a.exam_id, case when jsonb_typeof(p_answers) = 'object' then p_answers else '{}'::jsonb end)
               || public.mcq_clean_answers(a.exam_id, coalesce(a.draft, '{}'::jsonb));
  end if;
  select * into r from mcq_grade(e.id, v_final);
  s := mcq_score(e, r.correct, r.wrong);
  update mcq_attempts set submitted_at = now(), answers = v_final,
    score = s, correct = r.correct, wrong = r.wrong, skipped = r.skipped, total = r.total,
    seconds = least(extract(epoch from now() - started_at), e.duration_min * 60)::int where id = p_attempt;
  return jsonb_build_object('ok', true, 'score', s, 'correct', r.correct, 'wrong', r.wrong, 'skipped', r.skipped,
    'total', r.total, 'late', late);
end $function$;

-- warning save: same cleaning
CREATE OR REPLACE FUNCTION public.log_exam_warning(p_attempt uuid, p_answers jsonb DEFAULT NULL::jsonb, p_version bigint DEFAULT NULL::bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare w int; a mcq_attempts; e mcq_exams; r record; s numeric; v_merged jsonb; v_next bigint;
begin
  select * into a from mcq_attempts where id = p_attempt and user_id = auth.uid() and submitted_at is null for update;
  if not found then return jsonb_build_object('ok', false); end if;

  v_merged := coalesce(a.draft, '{}'::jsonb);
  v_next := coalesce(a.draft_version, 0);
  if p_answers is not null and jsonb_typeof(p_answers) = 'object' and octet_length(p_answers::text) <= 20000 then
    if p_version is null or p_version > v_next then
      v_merged := public.mcq_clean_answers(a.exam_id, p_answers) || public.mcq_clean_answers(a.exam_id, v_merged);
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
end $function$;

-- ---------- 3 + 5. results, catalog and ranking settle expired attempts first ----------
create or replace function public.my_exam_results() returns setof mcq_attempts
language plpgsql volatile security definer set search_path = public as $$
declare x uuid;
begin
  for x in select distinct a.exam_id from mcq_attempts a where a.user_id = auth.uid() and a.submitted_at is null loop
    perform public.mcq_finalize_stale(x);
  end loop;
  return query select * from mcq_attempts where user_id = auth.uid() and submitted_at is not null order by submitted_at desc;
end $$;

create or replace function public.exam_ranking(p_exam uuid)
returns table(rank bigint, name text, score numeric, seconds integer)
language plpgsql volatile security definer set search_path = public as $$
#variable_conflict use_column
declare e mcq_exams;
begin
  select * into e from mcq_exams where id = p_exam and published;
  if not found or not public.mcq_exam_access(e, auth.uid()) then return; end if;
  perform public.mcq_finalize_stale(p_exam);
  -- while the exam is still open, only a student who has finished may look at the board
  if not (e.ends_at is not null and e.ends_at <= now())
     and not exists (select 1 from mcq_attempts x where x.exam_id = p_exam and x.user_id = auth.uid() and x.submitted_at is not null) then
    return;
  end if;
  return query
    select rank() over (order by a.score desc, a.seconds), coalesce(p.name, 'Student'), a.score, a.seconds
    from (select distinct on (m.user_id) m.* from mcq_attempts m
           where m.exam_id = p_exam and m.submitted_at is not null order by m.user_id, m.score desc) a
    left join profiles p on p.id = a.user_id
    order by 1 limit 100;
end $$;

CREATE OR REPLACE FUNCTION public.get_mcq_catalog()
 RETURNS jsonb
 LANGUAGE plpgsql
 VOLATILE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  -- settle this student's expired, never-submitted attempts so their result shows up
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
  where e.published and auth.uid() is not null and public.is_onboarded()
    and e.starts_at is not null and e.ends_at is not null
    and public.mcq_exam_access(e, auth.uid())
    and (e.ends_at > now() - interval '30 days'
         or exists (select 1 from public.mcq_attempts a
                    where a.exam_id = e.id and a.user_id = auth.uid() and a.submitted_at is not null))
  );
end $function$;


-- grants (create or replace keeps them; stated again so the intent is explicit)
revoke all on function public.my_exam_results() from public, anon;
grant execute on function public.my_exam_results() to authenticated;
revoke all on function public.exam_ranking(uuid) from public, anon;
grant execute on function public.exam_ranking(uuid) to authenticated;
revoke all on function public.get_mcq_catalog() from public, anon;
grant execute on function public.get_mcq_catalog() to authenticated;
