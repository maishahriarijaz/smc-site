-- Step 38: MCQ v2 (Phase 1 - database layer only; no front-end change is required to run it).
-- Run once in the Supabase SQL editor AFTER step37. Idempotent: safe to re-run.
--
-- Adds, on top of the step7 / step28 exam engine:
--   * classes + subjects, exam subject/topic, per-question explanation
--   * scheduled AND live exams (server-side live state + countdown), shuffle flags, "no score below 0"
--   * review mode (answers/explanations are released only when safe - never while a retry is possible)
--   * progress autosave, stale-attempt finalizing, tab-switch warning log, race-safe start_exam
--   * admin RPCs: atomic question save, bulk import (Excel/CSV rows), results, per-question stats, regrade
--   * data-integrity guards (option count, answer-key range, "cannot publish an empty exam")
--
-- BACKWARD COMPATIBLE: start_exam / submit_exam / exam_ranking / my_exam_results keep their
-- signatures and the old response keys, so the current main-site runner keeps working unchanged.
-- Security model is unchanged: students never read mcq_questions / mcq_answer_keys directly.

-- ---------------------------------------------------------------------------------------------
-- 1) Columns
-- ---------------------------------------------------------------------------------------------
alter table public.mcq_exams
  add column if not exists subject       text,
  add column if not exists topic         text,
  add column if not exists exam_type     text        not null default 'scheduled',
  add column if not exists shuffle_q     boolean     not null default false,
  add column if not exists shuffle_opts  boolean     not null default false,
  add column if not exists floor_zero    boolean     not null default false,
  add column if not exists pre_minutes   int         not null default 2,
  add column if not exists review_mode   text        not null default 'after_end',
  add column if not exists live_state    text        not null default 'idle',
  add column if not exists live_started_at timestamptz,
  add column if not exists created_at    timestamptz not null default now();

alter table public.mcq_questions
  add column if not exists explanation text,
  add column if not exists topic       text;

alter table public.mcq_attempts
  add column if not exists warns       int         not null default 0,
  add column if not exists flagged     boolean     not null default false,
  add column if not exists draft       jsonb,
  add column if not exists skipped     int,
  add column if not exists total       int,
  add column if not exists auto_closed boolean     not null default false;

-- CHECK constraints are NOT VALID so old rows can never block the migration; new/changed rows are enforced.
alter table public.mcq_exams drop constraint if exists mcq_exams_v2_chk;
alter table public.mcq_exams add constraint mcq_exams_v2_chk check (
  exam_type in ('scheduled','live') and review_mode in ('never','after_submit','after_end')
  and live_state in ('idle','running','ended') and duration_min between 1 and 600
  and max_attempts between 1 and 50 and neg_mark >= 0 and neg_mark <= 5
  and pre_minutes between 0 and 120 and (ends_at is null or starts_at is null or ends_at > starts_at)) not valid;

alter table public.mcq_questions drop constraint if exists mcq_questions_options_chk;
alter table public.mcq_questions add constraint mcq_questions_options_chk check (
  jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 6) not valid;

create index if not exists mcq_questions_exam_idx   on public.mcq_questions (exam_id, pos);
create index if not exists mcq_attempts_exam_idx    on public.mcq_attempts (exam_id, user_id);
create index if not exists mcq_attempts_user_idx    on public.mcq_attempts (user_id, submitted_at desc);

-- ---------------------------------------------------------------------------------------------
-- 2) Classes and subjects (admin-managed, readable by signed-in users for filters)
-- ---------------------------------------------------------------------------------------------
create table if not exists public.mcq_classes (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(btrim(name)) between 1 and 80),
  sort int not null default 0
);
create table if not exists public.mcq_subjects (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.mcq_classes(id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 120),
  sort int not null default 0,
  unique (class_id, name)
);
alter table public.mcq_classes  enable row level security;
alter table public.mcq_subjects enable row level security;
drop policy if exists mcq_classes_read  on public.mcq_classes;
drop policy if exists mcq_classes_admin on public.mcq_classes;
drop policy if exists mcq_subj_read     on public.mcq_subjects;
drop policy if exists mcq_subj_admin    on public.mcq_subjects;
create policy mcq_classes_read  on public.mcq_classes  for select to authenticated using (true);
create policy mcq_classes_admin on public.mcq_classes  for all using (public.has_role(array['admin','editor'])) with check (public.has_role(array['admin','editor']));
create policy mcq_subj_read     on public.mcq_subjects for select to authenticated using (true);
create policy mcq_subj_admin    on public.mcq_subjects for all using (public.has_role(array['admin','editor'])) with check (public.has_role(array['admin','editor']));

-- ---------------------------------------------------------------------------------------------
-- 3) Integrity guards
-- ---------------------------------------------------------------------------------------------
-- 3a) the answer key must point at a real option
create or replace function public.mcq_key_guard() returns trigger
language plpgsql set search_path = public as $$
declare n int;
begin
  select jsonb_array_length(options) into n from mcq_questions where id = new.question_id;
  if n is null then raise exception 'question not found'; end if;
  if new.correct < 0 or new.correct >= n then
    raise exception 'correct answer index % is outside the % options', new.correct, n; end if;
  return new;
end $$;
drop trigger if exists mcq_key_guard_t on public.mcq_answer_keys;
create trigger mcq_key_guard_t before insert or update on public.mcq_answer_keys
  for each row execute function public.mcq_key_guard();

-- 3b) cannot publish an exam with no questions or with a question that has no key
create or replace function public.mcq_publish_guard() returns trigger
language plpgsql set search_path = public as $$
declare q int; k int;
begin
  if tg_op = 'UPDATE' then
    if old.published then return new; end if;
  end if;
  if new.published then
    select count(*) into q from mcq_questions where exam_id = new.id;
    select count(*) into k from mcq_questions x join mcq_answer_keys a on a.question_id = x.id where x.exam_id = new.id;
    if q = 0 then raise exception 'Cannot publish: the exam has no questions'; end if;
    if k <> q then raise exception 'Cannot publish: % question(s) have no correct answer set', q - k; end if;
  end if;
  return new;
end $$;
drop trigger if exists mcq_publish_guard_t on public.mcq_exams;
create trigger mcq_publish_guard_t before insert or update on public.mcq_exams
  for each row execute function public.mcq_publish_guard();

-- ---------------------------------------------------------------------------------------------
-- 4) Internal helpers (NOT granted to API roles)
-- ---------------------------------------------------------------------------------------------
-- 4a) grade an answers object {question_id: option_index} against the key. Ignores malformed values.
create or replace function public.mcq_grade(p_exam uuid, p_answers jsonb)
returns table(correct int, wrong int, skipped int, total int)
language plpgsql stable set search_path = public as $$
declare k record; g text; c int := 0; w int := 0; t int := 0;
begin
  p_answers := case when jsonb_typeof(p_answers) = 'object' then p_answers else '{}'::jsonb end;
  for k in select q.id, a.correct as ans, jsonb_array_length(q.options) as nopt
           from mcq_questions q join mcq_answer_keys a on a.question_id = q.id where q.exam_id = p_exam loop
    t := t + 1;
    g := p_answers ->> k.id::text;
    if g is not null and g ~ '^[0-9]{1,2}$' and g::int < k.nopt then
      if g::int = k.ans then c := c + 1; else w := w + 1; end if;
    end if;
  end loop;
  return query select c, w, t - c - w, t;
end $$;

-- 4b) effective deadline of an attempt (duration, capped by the window end / live end)
create or replace function public.mcq_deadline(e public.mcq_exams, a public.mcq_attempts) returns timestamptz
language sql stable as $$
  select least(
    a.started_at + make_interval(mins => e.duration_min),
    case when e.exam_type = 'live' and e.live_started_at is not null
         then e.live_started_at + make_interval(mins => e.duration_min) else 'infinity'::timestamptz end,
    coalesce(e.ends_at, 'infinity'::timestamptz));
$$;

-- 4c) score = correct - wrong*neg, optionally floored at 0
create or replace function public.mcq_score(e public.mcq_exams, c int, w int) returns numeric
language sql immutable as $$
  select case when e.floor_zero then greatest(0, c - w * e.neg_mark) else c - w * e.neg_mark end;
$$;

-- 4d) close attempts that were never submitted once their deadline (+30 s grace) has passed.
--     They are graded from the last autosaved draft, so a refresh/crash does not erase work.
create or replace function public.mcq_finalize_stale(p_exam uuid) returns int
language plpgsql security definer set search_path = public as $$
declare e mcq_exams; a mcq_attempts; r record; n int := 0; s numeric;
begin
  select * into e from mcq_exams where id = p_exam;
  if not found then return 0; end if;
  for a in select * from mcq_attempts where exam_id = p_exam and submitted_at is null for update skip locked loop
    if now() > mcq_deadline(e, a) + interval '30 seconds' then
      select * into r from mcq_grade(p_exam, coalesce(a.draft, '{}'::jsonb));
      s := mcq_score(e, r.correct, r.wrong);
      update mcq_attempts set submitted_at = mcq_deadline(e, a), answers = coalesce(a.draft, '{}'::jsonb),
        score = s, correct = r.correct, wrong = r.wrong, skipped = r.skipped, total = r.total,
        seconds = greatest(0, extract(epoch from mcq_deadline(e, a) - a.started_at))::int, auto_closed = true
      where id = a.id;
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

-- ---------------------------------------------------------------------------------------------
-- 5) Student RPCs (same names/signatures as step7; extra keys are additive)
-- ---------------------------------------------------------------------------------------------
create or replace function public.start_exam(p_exam uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e public.mcq_exams; a uuid; n int; me uuid := auth.uid(); dl timestamptz; at_row mcq_attempts;
begin
  if me is null then return jsonb_build_object('ok', false, 'code', 'auth', 'msg', 'লগইন করুন'); end if;
  -- serialise concurrent starts by the same student for the same exam (closes the attempt-limit race)
  perform pg_advisory_xact_lock(hashtextextended(me::text || p_exam::text, 0));

  select * into e from mcq_exams where id = p_exam and published;
  if not found then return jsonb_build_object('ok', false, 'code', 'closed', 'msg', 'পরীক্ষা চালু নেই'); end if;
  if exists (select 1 from student_flags where user_id = me and blocked) then
    return jsonb_build_object('ok', false, 'code', 'blocked', 'msg', 'অ্যাকাউন্ট ব্লক করা আছে'); end if;

  perform mcq_finalize_stale(p_exam);

  -- resume an attempt that is still running (page refresh must not burn another attempt)
  select * into at_row from mcq_attempts
    where exam_id = p_exam and user_id = me and submitted_at is null order by started_at desc limit 1;
  if found then
    dl := mcq_deadline(e, at_row);
    return jsonb_build_object('ok', true, 'resumed', true, 'attempt', at_row.id, 'duration_min', e.duration_min,
      'started_at', at_row.started_at, 'deadline', dl, 'server_now', now(), 'seconds_left', greatest(0, extract(epoch from dl - now()))::int,
      'draft', coalesce(at_row.draft, '{}'::jsonb), 'shuffle_opts', e.shuffle_opts, 'floor_zero', e.floor_zero,
      'neg_mark', e.neg_mark, 'exam_type', e.exam_type,
      'questions', (select jsonb_agg(jsonb_build_object('id', id, 'q', q, 'options', options) order by pos, id)
                    from mcq_questions where exam_id = p_exam));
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

  insert into mcq_attempts(exam_id, user_id) values (p_exam, me) returning * into at_row;
  dl := mcq_deadline(e, at_row);
  return jsonb_build_object('ok', true, 'resumed', false, 'attempt', at_row.id, 'duration_min', e.duration_min,
    'started_at', at_row.started_at, 'deadline', dl, 'server_now', now(), 'seconds_left', greatest(0, extract(epoch from dl - now()))::int,
    'shuffle_opts', e.shuffle_opts, 'floor_zero', e.floor_zero, 'neg_mark', e.neg_mark, 'exam_type', e.exam_type,
    'questions', (select jsonb_agg(jsonb_build_object('id', id, 'q', q, 'options', options)
                    order by case when e.shuffle_q then random() end, pos, id)
                  from mcq_questions where exam_id = p_exam));
end $$;

create or replace function public.save_exam_progress(p_attempt uuid, p_answers jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a mcq_attempts; e mcq_exams;
begin
  select * into a from mcq_attempts where id = p_attempt and user_id = auth.uid() and submitted_at is null;
  if not found then return jsonb_build_object('ok', false); end if;
  select * into e from mcq_exams where id = a.exam_id;
  if now() > mcq_deadline(e, a) + interval '30 seconds' then return jsonb_build_object('ok', false, 'code', 'late'); end if;
  if jsonb_typeof(p_answers) <> 'object' or octet_length(p_answers::text) > 20000 then
    return jsonb_build_object('ok', false, 'code', 'bad'); end if;
  update mcq_attempts set draft = p_answers where id = p_attempt;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.submit_exam(p_attempt uuid, p_answers jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a mcq_attempts; e mcq_exams; r record; s numeric; late boolean;
begin
  select * into a from mcq_attempts where id = p_attempt and user_id = auth.uid() and submitted_at is null for update;
  if not found then return jsonb_build_object('ok', false, 'msg', 'চেষ্টা পাওয়া যায়নি'); end if;
  select * into e from mcq_exams where id = a.exam_id;
  late := now() > mcq_deadline(e, a) + interval '30 seconds';
  -- timed out: the server ignores late answers and grades what was autosaved before the deadline
  if late then p_answers := coalesce(a.draft, '{}'::jsonb); end if;
  select * into r from mcq_grade(e.id, p_answers);
  s := mcq_score(e, r.correct, r.wrong);
  update mcq_attempts set submitted_at = now(), answers = case when jsonb_typeof(p_answers) = 'object' then p_answers else '{}'::jsonb end,
    score = s, correct = r.correct, wrong = r.wrong, skipped = r.skipped, total = r.total,
    seconds = least(extract(epoch from now() - started_at), e.duration_min * 60 + 30)::int where id = p_attempt;
  return jsonb_build_object('ok', true, 'score', s, 'correct', r.correct, 'wrong', r.wrong, 'skipped', r.skipped,
    'total', r.total, 'late', late);
end $$;

-- tab-switch / focus-loss log. The client auto-submits at the limit; the server records it and flags the attempt.
create or replace function public.log_exam_warning(p_attempt uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare w int;
begin
  update mcq_attempts set warns = warns + 1, flagged = (warns + 1 >= 3)
    where id = p_attempt and user_id = auth.uid() and submitted_at is null returning warns into w;
  if w is null then return jsonb_build_object('ok', false); end if;
  return jsonb_build_object('ok', true, 'warns', w);
end $$;

-- review (correct answers + explanations): released only when it cannot help a retry
create or replace function public.exam_review(p_attempt uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a mcq_attempts; e mcq_exams; used int; allowed boolean; window_over boolean;
begin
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
  return jsonb_build_object('ok', true, 'available', true, 'items', (
    select jsonb_agg(jsonb_build_object('id', q.id, 'q', q.q, 'options', q.options, 'correct', k.correct,
      'given', case when (a.answers ->> q.id::text) ~ '^[0-9]{1,2}$' then (a.answers ->> q.id::text)::int end,
      'explanation', q.explanation) order by q.pos, q.id)
    from mcq_questions q join mcq_answer_keys k on k.question_id = q.id where q.exam_id = e.id));
end $$;

-- live exam clock for polling clients (server time, so changing the device clock gives nothing)
create or replace function public.live_exam_status(p_exam uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare e mcq_exams; st text;
begin
  select * into e from mcq_exams where id = p_exam and published;
  if not found then return jsonb_build_object('ok', false); end if;
  st := e.live_state;
  if st = 'running' and now() > e.live_started_at + make_interval(mins => e.duration_min) then st := 'ended'; end if;
  return jsonb_build_object('ok', true, 'exam_type', e.exam_type, 'state', st, 'server_now', now(),
    'started_at', e.live_started_at, 'duration_min', e.duration_min,
    'seconds_left', case when st = 'running' then greatest(0, extract(epoch from e.live_started_at + make_interval(mins => e.duration_min) - now()))::int end,
    'starts_at', e.starts_at, 'pre_minutes', e.pre_minutes);
end $$;

-- catalogue for the student dashboard: published exams, current/upcoming + ended in the last 30 days
create or replace function public.get_mcq_catalog() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', e.id, 'title', e.title, 'class_name', e.class_name, 'subject', e.subject, 'topic', e.topic,
    'exam_type', e.exam_type, 'duration_min', e.duration_min, 'max_attempts', e.max_attempts, 'neg_mark', e.neg_mark,
    'starts_at', e.starts_at, 'ends_at', e.ends_at, 'pre_minutes', e.pre_minutes, 'live_state', e.live_state,
    'questions', (select count(*) from mcq_questions q where q.exam_id = e.id),
    'my_attempts', (select count(*) from mcq_attempts a where a.exam_id = e.id and a.user_id = auth.uid()),
    'server_now', now())
    order by e.starts_at nulls last, e.title), '[]'::jsonb)
  from mcq_exams e
  where e.published and auth.uid() is not null
    and (e.ends_at is null or e.ends_at > now() - interval '30 days');
$$;

-- ---------------------------------------------------------------------------------------------
-- 6) Admin RPCs (role checked inside; also revoked from anon)
-- ---------------------------------------------------------------------------------------------
create or replace function public.mcq_require_admin() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_role(array['admin','editor']) then raise exception 'not allowed' using errcode = '42501'; end if;
end $$;

-- atomic add/edit of one question + its key. p_id null = create. Returns the question id.
create or replace function public.admin_save_question(p_exam uuid, p_id uuid, p_q text, p_options jsonb,
  p_correct int, p_explanation text default null, p_topic text default null, p_pos int default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare qid uuid := p_id; pos_ int := p_pos;
begin
  perform mcq_require_admin();
  if p_q is null or btrim(p_q) = '' then raise exception 'question text is required'; end if;
  if jsonb_typeof(p_options) <> 'array' or jsonb_array_length(p_options) not between 2 and 6 then
    raise exception 'a question needs 2 to 6 options'; end if;
  if p_correct is null or p_correct < 0 or p_correct >= jsonb_array_length(p_options) then
    raise exception 'choose the correct option'; end if;
  if not exists (select 1 from mcq_exams where id = p_exam) then raise exception 'exam not found'; end if;
  if qid is null then
    select coalesce(max(pos), 0) + 1 into pos_ from mcq_questions where exam_id = p_exam;
    insert into mcq_questions(exam_id, pos, q, options, explanation, topic)
      values (p_exam, coalesce(p_pos, pos_), btrim(p_q), p_options, nullif(btrim(p_explanation), ''), nullif(btrim(p_topic), ''))
      returning id into qid;
  else
    update mcq_questions set q = btrim(p_q), options = p_options, explanation = nullif(btrim(p_explanation), ''),
      topic = nullif(btrim(p_topic), ''), pos = coalesce(p_pos, pos) where id = qid and exam_id = p_exam;
    if not found then raise exception 'question not found in this exam'; end if;
  end if;
  insert into mcq_answer_keys(question_id, correct) values (qid, p_correct)
    on conflict (question_id) do update set correct = excluded.correct;
  return qid;
end $$;

-- bulk import: p_rows = [{"q":"..","options":["..",".."],"correct":0,"explanation":"..","topic":".."}]. All-or-nothing.
create or replace function public.admin_import_questions(p_exam uuid, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb; i int := 0; base int; qid uuid;
begin
  perform mcq_require_admin();
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then raise exception 'no rows to import'; end if;
  if jsonb_array_length(p_rows) > 1000 then raise exception 'at most 1000 questions per import'; end if;
  if not exists (select 1 from mcq_exams where id = p_exam) then raise exception 'exam not found'; end if;
  select coalesce(max(pos), 0) into base from mcq_questions where exam_id = p_exam;
  for r in select * from jsonb_array_elements(p_rows) loop
    i := i + 1;
    begin
      qid := admin_save_question(p_exam, null, r ->> 'q', r -> 'options', (r ->> 'correct')::int,
                                 r ->> 'explanation', r ->> 'topic', base + i);
    exception when others then
      raise exception 'row %: %', i, sqlerrm;
    end;
  end loop;
  return jsonb_build_object('ok', true, 'imported', i);
end $$;

-- results table for one exam (also closes stale attempts first)
create or replace function public.admin_exam_results(p_exam uuid) returns table(
  attempt_id uuid, user_id uuid, name text, email text, class_name text, roll text,
  score numeric, correct int, wrong int, skipped int, total int, seconds int, warns int, flagged boolean,
  auto_closed boolean, submitted_at timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role(array['admin','editor','support']) then raise exception 'not allowed' using errcode = '42501'; end if;
  perform mcq_finalize_stale(p_exam);
  return query
    select a.id, a.user_id, p.name, p.email, f.class_name, f.roll, a.score, a.correct, a.wrong, a.skipped, a.total,
           a.seconds, a.warns, a.flagged, a.auto_closed, a.submitted_at
    from mcq_attempts a left join profiles p on p.id = a.user_id left join student_flags f on f.user_id = a.user_id
    where a.exam_id = p_exam and a.submitted_at is not null
    order by a.score desc nulls last, a.seconds;
end $$;

-- per-question difficulty: how many got it right / wrong / skipped
create or replace function public.admin_exam_question_stats(p_exam uuid) returns table(
  question_id uuid, pos int, q text, right_n bigint, wrong_n bigint, skipped_n bigint, pct_right numeric)
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role(array['admin','editor','support']) then raise exception 'not allowed' using errcode = '42501'; end if;
  return query
    with att as (select answers from mcq_attempts where exam_id = p_exam and submitted_at is not null),
    x as (select q.id, q.pos, q.q, k.correct,
            (select count(*) from att where (att.answers ->> q.id::text) ~ '^[0-9]{1,2}$'
                                        and (att.answers ->> q.id::text)::int = k.correct) as r,
            (select count(*) from att where (att.answers ->> q.id::text) ~ '^[0-9]{1,2}$'
                                        and (att.answers ->> q.id::text)::int <> k.correct) as w,
            (select count(*) from att) as n
          from mcq_questions q join mcq_answer_keys k on k.question_id = q.id where q.exam_id = p_exam)
    select x.id, x.pos, x.q, x.r, x.w, x.n - x.r - x.w, case when x.n = 0 then 0 else round(x.r * 100.0 / x.n, 1) end
    from x order by x.pos, x.id;
end $$;

-- fix a wrong answer key, then re-grade every submitted attempt of the exam. Returns how many scores changed.
create or replace function public.admin_regrade_exam(p_exam uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e mcq_exams; a mcq_attempts; r record; s numeric; changed int := 0; total_n int := 0;
begin
  perform mcq_require_admin();
  select * into e from mcq_exams where id = p_exam;
  if not found then raise exception 'exam not found'; end if;
  for a in select * from mcq_attempts where exam_id = p_exam and submitted_at is not null for update loop
    total_n := total_n + 1;
    select * into r from mcq_grade(p_exam, coalesce(a.answers, '{}'::jsonb));
    s := mcq_score(e, r.correct, r.wrong);
    if s is distinct from a.score or r.correct is distinct from a.correct then changed := changed + 1; end if;
    update mcq_attempts set score = s, correct = r.correct, wrong = r.wrong, skipped = r.skipped, total = r.total where id = a.id;
  end loop;
  return jsonb_build_object('ok', true, 'attempts', total_n, 'changed', changed);
end $$;

-- live exam controls
create or replace function public.admin_live_start(p_exam uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e mcq_exams;
begin
  perform mcq_require_admin();
  select * into e from mcq_exams where id = p_exam for update;
  if not found or e.exam_type <> 'live' then raise exception 'not a live exam'; end if;
  if not e.published then raise exception 'publish the exam first'; end if;
  update mcq_exams set live_state = 'running', live_started_at = now() where id = p_exam;
  return jsonb_build_object('ok', true, 'started_at', now(), 'duration_min', e.duration_min);
end $$;

create or replace function public.admin_live_end(p_exam uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform mcq_require_admin();
  update mcq_exams set live_state = 'ended' where id = p_exam and exam_type = 'live';
  if not found then raise exception 'not a live exam'; end if;
  perform mcq_finalize_stale(p_exam);
  return jsonb_build_object('ok', true);
end $$;

-- start a live exam over again (clears the clock; existing attempts are kept)
create or replace function public.admin_live_reset(p_exam uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform mcq_require_admin();
  update mcq_exams set live_state = 'idle', live_started_at = null where id = p_exam and exam_type = 'live';
  if not found then raise exception 'not a live exam'; end if;
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------------------------------------
-- 7) Grants (default PUBLIC execute is removed; anon gets nothing)
-- ---------------------------------------------------------------------------------------------
revoke all on function public.mcq_grade(uuid, jsonb), public.mcq_deadline(public.mcq_exams, public.mcq_attempts),
  public.mcq_score(public.mcq_exams, int, int), public.mcq_finalize_stale(uuid), public.mcq_require_admin(),
  public.mcq_key_guard(), public.mcq_publish_guard() from public, anon, authenticated;

revoke all on function public.start_exam(uuid), public.submit_exam(uuid, jsonb), public.save_exam_progress(uuid, jsonb),
  public.log_exam_warning(uuid), public.exam_review(uuid), public.live_exam_status(uuid), public.get_mcq_catalog(),
  public.admin_save_question(uuid, uuid, text, jsonb, int, text, text, int),
  public.admin_import_questions(uuid, jsonb), public.admin_exam_results(uuid), public.admin_exam_question_stats(uuid),
  public.admin_regrade_exam(uuid), public.admin_live_start(uuid), public.admin_live_end(uuid), public.admin_live_reset(uuid)
  from public, anon;

grant execute on function public.start_exam(uuid), public.submit_exam(uuid, jsonb), public.save_exam_progress(uuid, jsonb),
  public.log_exam_warning(uuid), public.exam_review(uuid), public.live_exam_status(uuid), public.get_mcq_catalog(),
  public.admin_save_question(uuid, uuid, text, jsonb, int, text, text, int),
  public.admin_import_questions(uuid, jsonb), public.admin_exam_results(uuid), public.admin_exam_question_stats(uuid),
  public.admin_regrade_exam(uuid), public.admin_live_start(uuid), public.admin_live_end(uuid), public.admin_live_reset(uuid)
  to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 8) Quick self-check (read-only): both numbers should be 0 after the migration
-- ---------------------------------------------------------------------------------------------
-- select count(*) from public.mcq_exams e where e.published and not exists (select 1 from public.mcq_questions q where q.exam_id = e.id);
-- select count(*) from public.mcq_questions q left join public.mcq_answer_keys k on k.question_id = q.id where k.question_id is null;
