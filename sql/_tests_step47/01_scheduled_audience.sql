-- Scratch-database test for step47 (v35 Part 2). Never run on production: it ends with ROLLBACK.
-- Run after step1..step47 on a throwaway Postgres/Supabase branch (see README.md in this folder):
--   psql "$SCRATCH_DB_URL" -v ON_ERROR_STOP=1 -f 01_scheduled_audience.sql
-- Every check is an assertion: a wrong result raises "FAIL: ..." and stops the run (non-zero exit).
begin;

create function pg_temp.t(nm text, ok boolean) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FAIL: %', nm; end if;
  raise notice 'PASS: %', nm;
end $$;

-- ---- people: admin, A (enrolled in c1, Class 9), B (not enrolled, Class 9), C (Class 10, not enrolled) -------------------
insert into auth.users(id, email, raw_app_meta_data) values
 ('a0000000-0000-0000-0000-000000000001','admin@t.local','{"provider":"google"}'),
 ('a0000000-0000-0000-0000-0000000000a1','a@t.local','{"provider":"google"}'),
 ('a0000000-0000-0000-0000-0000000000b1','b@t.local','{"provider":"google"}'),
 ('a0000000-0000-0000-0000-0000000000c1','c@t.local','{"provider":"google"}');
update public.profiles set role='admin', name='Admin' where id='a0000000-0000-0000-0000-000000000001';
update public.profiles set name='Stu A', phone='01700000101', cls='Class 9',  division='Dhaka', dist='Dhaka', onboarded_at=now() where id='a0000000-0000-0000-0000-0000000000a1';
update public.profiles set name='Stu B', phone='01700000102', cls=' class   9 ', division='Dhaka', dist='Dhaka', onboarded_at=now() where id='a0000000-0000-0000-0000-0000000000b1';
update public.profiles set name='Stu C', phone='01700000103', cls='Class 10', division='Dhaka', dist='Dhaka', onboarded_at=now() where id='a0000000-0000-0000-0000-0000000000c1';

insert into public.courses(id, title, status) values ('c1','Course One','published'), ('c2','Course Two','published');
insert into public.enrollments(user_id, course_id) values ('a0000000-0000-0000-0000-0000000000a1','c1');

-- ---- exam factory: draft + 1 question + key, then publish (offsets in minutes from now) ----------------------------------
create function pg_temp.mk(p_id uuid, p_title text, p_aud text, p_course text, p_cls text,
                           p_start int, p_end int, p_dur int, p_rev text default 'after_submit') returns void
language plpgsql as $$
declare q uuid := gen_random_uuid();
begin
  insert into public.mcq_exams(id, title, audience, course_id, class_name, duration_min, review_mode, published, starts_at, ends_at)
    values (p_id, p_title, p_aud, p_course, p_cls, p_dur, p_rev, false,
            now() + make_interval(mins => p_start), now() + make_interval(mins => p_end));
  insert into public.mcq_questions(id, exam_id, pos, q, options, explanation) values (q, p_id, 1, 'Q of '||p_title, '["a","b","c"]', 'because '||p_title);
  insert into public.mcq_answer_keys values (q, 1);
  -- an exam that has already finished cannot be published through the guard (that is tested in A3), so fixtures bypass it
  if p_end < 0 then alter table public.mcq_exams disable trigger mcq_schedule_guard_t; end if;
  update public.mcq_exams set published = true where id = p_id;
  if p_end < 0 then alter table public.mcq_exams enable trigger mcq_schedule_guard_t; end if;
end $$;

select pg_temp.mk('e0000000-0000-0000-0000-000000000001','pub-open',   'public','',  null,       -10,   60, 30);
select pg_temp.mk('e0000000-0000-0000-0000-000000000002','pub-up',     'public','',  null,       120,  180, 30);
select pg_temp.mk('e0000000-0000-0000-0000-000000000003','pub-fin',    'public','',  null,     -4320,-4260, 30);
select pg_temp.mk('e0000000-0000-0000-0000-000000000004','pub-cls10',  'public','',  'Class 10', -10,   60, 30);
select pg_temp.mk('e0000000-0000-0000-0000-000000000005','course-open','course','c1', null,       -10,   60, 30);
select pg_temp.mk('e0000000-0000-0000-0000-000000000006','course-up',  'course','c1', null,        90,  150, 30);
select pg_temp.mk('e0000000-0000-0000-0000-000000000007','course-c2',  'course','c2', null,       -10,   60, 30);
select pg_temp.mk('e0000000-0000-0000-0000-000000000008','late',       'public','',  null,       -50,   10, 30);
select pg_temp.mk('e0000000-0000-0000-0000-000000000009','review-end', 'public','',  null,       -10,   60, 30, 'after_end');

-- legacy: a published exam with no schedule (as created before v35)
insert into public.mcq_exams(id, title, duration_min, published) values ('e0000000-0000-0000-0000-0000000000f0','legacy-unscheduled',30,false);
insert into public.mcq_questions(id, exam_id, pos, q, options) values ('b0000000-0000-0000-0000-0000000000f0','e0000000-0000-0000-0000-0000000000f0',1,'L','["a","b"]');
insert into public.mcq_answer_keys values ('b0000000-0000-0000-0000-0000000000f0',0);
alter table public.mcq_exams disable trigger mcq_schedule_guard_t;
update public.mcq_exams set published = true where id = 'e0000000-0000-0000-0000-0000000000f0';
alter table public.mcq_exams enable trigger mcq_schedule_guard_t;

insert into public.mcq_exams(id,title,published) values ('e0000000-0000-0000-0000-0000000000a1','no-sched',false);
insert into public.mcq_questions(id,exam_id,pos,q,options) values ('b0000000-0000-0000-0000-0000000000a1','e0000000-0000-0000-0000-0000000000a1',1,'x','["a","b"]');
insert into public.mcq_answer_keys values ('b0000000-0000-0000-0000-0000000000a1',0);

-- =====================================================================================================================
-- A. schedule / audience triggers
-- =====================================================================================================================
do $$
declare m text; d record;
begin
  -- A1 publishing without a schedule (draft 'no-sched' with one question + key was created in the setup above)
  begin
    update public.mcq_exams set published = true where id = 'e0000000-0000-0000-0000-0000000000a1';
    m := 'no error';
  exception when others then m := sqlerrm; end;
  perform pg_temp.t('A1 cannot publish without start/end time (' || m || ')', m like 'Cannot publish: set the start time and end time%');

  -- A2 end time must leave room for the full duration
  begin
    update public.mcq_exams set starts_at = now() + interval '1 hour', ends_at = now() + interval '1 hour 20 minutes', duration_min = 30, published = true
      where id = 'e0000000-0000-0000-0000-0000000000a1';
    m := 'no error';
  exception when others then m := sqlerrm; end;
  perform pg_temp.t('A2 end time shorter than duration is refused (' || m || ')', m like 'Cannot publish: the end time must leave room%');

  -- A3 end time already in the past
  begin
    update public.mcq_exams set starts_at = now() - interval '3 hours', ends_at = now() - interval '1 hour', duration_min = 30, published = true
      where id = 'e0000000-0000-0000-0000-0000000000a1';
    m := 'no error';
  exception when others then m := sqlerrm; end;
  perform pg_temp.t('A3 cannot publish an exam whose end is in the past (' || m || ')', m like 'Cannot publish: the end time is already in the past%');

  -- A4 course exam without a course
  begin
    insert into public.mcq_exams(id,title,audience) values ('e0000000-0000-0000-0000-0000000000a4','nocourse','course');
    m := 'no error';
  exception when others then m := sqlerrm; end;
  perform pg_temp.t('A4 course exam needs a course (' || m || ')', m like 'Course exam needs a course%');

  -- A5 valid schedule publishes; exam_type is forced to scheduled even if someone sends "live"
  update public.mcq_exams set exam_type = 'live', starts_at = now() + interval '1 hour', ends_at = now() + interval '2 hours', duration_min = 30, published = true
    where id = 'e0000000-0000-0000-0000-0000000000a1';
  select * into d from public.mcq_exams where id = 'e0000000-0000-0000-0000-0000000000a1';
  perform pg_temp.t('A5 valid schedule publishes and exam_type is forced to scheduled', d.published and d.exam_type = 'scheduled');

  -- A6 public audience clears course_id
  update public.mcq_exams set audience = 'public', course_id = 'c1' where id = 'e0000000-0000-0000-0000-0000000000a1';
  select * into d from public.mcq_exams where id = 'e0000000-0000-0000-0000-0000000000a1';
  perform pg_temp.t('A6 public audience clears course_id', d.course_id is null);
  update public.mcq_exams set published = false where id = 'e0000000-0000-0000-0000-0000000000a1';   -- keep it out of the catalogue checks below

  -- A7 default review mode of a brand-new exam
  insert into public.mcq_exams(id,title) values ('e0000000-0000-0000-0000-0000000000a7','defaults');
  select * into d from public.mcq_exams where id = 'e0000000-0000-0000-0000-0000000000a7';
  perform pg_temp.t('A7 new exam defaults: audience public, review after_end (step51: no answer key while the window is open), 1 attempt', d.audience='public' and d.review_mode='after_end' and d.max_attempts=1 and d.exam_type='scheduled');

  -- A8 deleting a course blanks course_id but is not blocked by the guard
  insert into public.courses(id,title,status) values ('c3','Temp','published');
  perform pg_temp.mk('e0000000-0000-0000-0000-0000000000a8','course-c3','course','c3',null,-10,60,30);
  delete from public.courses where id = 'c3';
  select * into d from public.mcq_exams where id = 'e0000000-0000-0000-0000-0000000000a8';
  perform pg_temp.t('A8 deleting a course is allowed; its exam keeps existing with course_id null', found and d.course_id is null);
end $$;

-- =====================================================================================================================
-- B. student catalogue
-- =====================================================================================================================
do $$
declare r jsonb; titles text; x jsonb;
begin
  perform set_config('request.jwt.claim.sub','a0000000-0000-0000-0000-0000000000a1', true);
  set local role authenticated;
  r := public.get_mcq_catalog();
  reset role;
  select string_agg(e->>'title', ',' order by e->>'title') into titles from jsonb_array_elements(r) e;
  perform pg_temp.t('B1 enrolled Class-9 student A sees public + own-course exams only (' || titles || ')',
    titles = 'course-open,course-up,late,pub-fin,pub-open,pub-up,review-end');
  select e into x from jsonb_array_elements(r) e where e->>'title' = 'pub-up';
  perform pg_temp.t('B2 upcoming exam: state, seconds_to_start, cannot start', x->>'state'='upcoming' and (x->>'seconds_to_start')::int between 7100 and 7200 and (x->>'can_start')::boolean = false);
  select e into x from jsonb_array_elements(r) e where e->>'title' = 'pub-open';
  perform pg_temp.t('B3 open exam: state, seconds_to_end, can start', x->>'state'='open' and (x->>'seconds_to_end')::int between 3500 and 3600 and (x->>'can_start')::boolean);
  select e into x from jsonb_array_elements(r) e where e->>'title' = 'pub-fin';
  perform pg_temp.t('B4 finished exam: state finished', x->>'state'='finished');
  select e into x from jsonb_array_elements(r) e where e->>'title' = 'course-open';
  perform pg_temp.t('B5 course exam carries course id and title', x->>'audience'='course' and x->>'course_id'='c1' and x->>'course_title'='Course One');
  perform pg_temp.t('B6 catalogue order: open first, then upcoming, then finished',
    (select array_agg(e->>'state') from jsonb_array_elements(r) e) = array['open','open','open','open','upcoming','upcoming','finished']);

  perform set_config('request.jwt.claim.sub','a0000000-0000-0000-0000-0000000000b1', true);
  set local role authenticated;
  r := public.get_mcq_catalog();
  reset role;
  select string_agg(e->>'title', ',' order by e->>'title') into titles from jsonb_array_elements(r) e;
  perform pg_temp.t('B7 non-enrolled student B (messy class spacing) sees public exams, no course exams (' || titles || ')',
    titles = 'late,pub-fin,pub-open,pub-up,review-end');

  perform set_config('request.jwt.claim.sub','a0000000-0000-0000-0000-0000000000c1', true);
  set local role authenticated;
  r := public.get_mcq_catalog();
  reset role;
  select string_agg(e->>'title', ',' order by e->>'title') into titles from jsonb_array_elements(r) e;
  perform pg_temp.t('B8 Class-10 student sees the Class 10 exam too (' || titles || ')', titles like '%pub-cls10%');

  perform set_config('request.jwt.claim.sub','', true);
  set local role authenticated;
  r := public.get_mcq_catalog();
  reset role;
  perform pg_temp.t('B9 no user -> empty catalogue', jsonb_array_length(r) = 0);
end $$;

-- =====================================================================================================================
-- C. start_exam
-- =====================================================================================================================
do $$
declare r jsonb; att uuid; q uuid := null;
begin
  -- C1 not enrolled -> refused, and the schedule is not revealed
  perform set_config('request.jwt.claim.sub','a0000000-0000-0000-0000-0000000000b1', true);
  set local role authenticated;
  r := public.start_exam('e0000000-0000-0000-0000-000000000005');
  reset role;
  perform pg_temp.t('C1 non-enrolled student cannot start a course exam', r->>'code' = 'not_enrolled' and r->'starts_at' is null);

  perform set_config('request.jwt.claim.sub','a0000000-0000-0000-0000-0000000000b1', true);
  set local role authenticated;
  r := public.start_exam('e0000000-0000-0000-0000-000000000006');
  reset role;
  perform pg_temp.t('C2 non-enrolled student gets no countdown data for an upcoming course exam', r->>'code' = 'not_enrolled' and r->'seconds_to_start' is null);

  -- C3 enrolled student, upcoming course exam -> countdown data
  perform set_config('request.jwt.claim.sub','a0000000-0000-0000-0000-0000000000a1', true);
  set local role authenticated;
  r := public.start_exam('e0000000-0000-0000-0000-000000000006');
  reset role;
  perform pg_temp.t('C3 early start returns not_started + starts_at + seconds_to_start',
    r->>'code' = 'not_started' and r->>'starts_at' is not null and (r->>'seconds_to_start')::int between 5300 and 5400 and r->>'server_now' is not null);
  perform pg_temp.t('C3b no attempt was created by an early start', not exists (select 1 from public.mcq_attempts where exam_id = 'e0000000-0000-0000-0000-000000000006'));

  -- C4 enrolled student, open course exam -> starts, questions delivered without keys
  set local role authenticated;
  r := public.start_exam('e0000000-0000-0000-0000-000000000005');
  reset role;
  perform pg_temp.t('C4 enrolled student starts an open course exam, questions have no answer key',
    (r->>'ok')::boolean and jsonb_array_length(r->'questions') = 1 and not (r->'questions'->0 ? 'correct') and (r->>'seconds_left')::int between 1700 and 1800);

  -- C5 refresh resumes the same attempt
  set local role authenticated;
  att := (r->>'attempt')::uuid;
  r := public.start_exam('e0000000-0000-0000-0000-000000000005');
  reset role;
  perform pg_temp.t('C5 second call resumes the same attempt', (r->>'resumed')::boolean and (r->>'attempt')::uuid = att);

  -- C6 submit, then no second attempt (max_attempts = 1)
  set local role authenticated;
  perform public.submit_exam(att, '{}'::jsonb);
  r := public.start_exam('e0000000-0000-0000-0000-000000000005');
  reset role;
  perform pg_temp.t('C6 after submitting, a second attempt is refused', r->>'code' = 'limit');

  -- C7 a finished exam cannot be started
  set local role authenticated;
  r := public.start_exam('e0000000-0000-0000-0000-000000000003');
  reset role;
  perform pg_temp.t('C7 finished exam -> ended', r->>'code' = 'ended');

  -- C8 late joiner: deadline is the exam end (10 min left), not start + 30 min
  set local role authenticated;
  r := public.start_exam('e0000000-0000-0000-0000-000000000008');
  reset role;
  perform pg_temp.t('C8 late joiner timer stops at the exam end time (about 10 min, flagged late_join)',
    (r->>'ok')::boolean and (r->>'seconds_left')::int between 500 and 600 and (r->>'late_join')::boolean);

  -- C9 on-time starter gets the full duration
  set local role authenticated;
  r := public.start_exam('e0000000-0000-0000-0000-000000000001');
  reset role;
  perform pg_temp.t('C9 on-time starter gets the full duration, late_join false', (r->>'seconds_left')::int between 1700 and 1800 and not (r->>'late_join')::boolean);

  -- C10 legacy unscheduled exam
  set local role authenticated;
  r := public.start_exam('e0000000-0000-0000-0000-0000000000f0');
  reset role;
  perform pg_temp.t('C10 legacy exam without a schedule cannot be started', r->>'code' = 'not_scheduled');

  -- C11 class filter still works for public exams
  perform set_config('request.jwt.claim.sub','a0000000-0000-0000-0000-0000000000a1', true);
  set local role authenticated;
  r := public.start_exam('e0000000-0000-0000-0000-000000000004');
  reset role;
  perform pg_temp.t('C11 public exam with a class filter refuses another class', r->>'code' = 'class_mismatch');

  -- C12 anonymous
  perform set_config('request.jwt.claim.sub','', true);
  set local role authenticated;
  r := public.start_exam('e0000000-0000-0000-0000-000000000001');
  reset role;
  perform pg_temp.t('C12 no user -> auth', r->>'code' = 'auth');
end $$;

-- =====================================================================================================================
-- D. review (the step46 bug), ranking, row-level security
-- =====================================================================================================================
do $$
declare r jsonb; att uuid; n int; qid uuid; own_n int;
begin
  perform set_config('request.jwt.claim.sub','a0000000-0000-0000-0000-0000000000a1', true);
  select id into att from public.mcq_attempts where exam_id = 'e0000000-0000-0000-0000-000000000005' and user_id = 'a0000000-0000-0000-0000-0000000000a1';
  set local role authenticated;
  r := public.exam_review(att);
  reset role;
  perform pg_temp.t('D1 exam_review works (was failing: column k.explanation) and shows the explanation',
    (r->>'ok')::boolean and (r->>'available')::boolean and r->'items'->0->>'explanation' = 'because course-open' and (r->'items'->0->>'correct')::int = 1);

  -- review_mode after_end: hidden while the window is open
  set local role authenticated;
  perform public.start_exam('e0000000-0000-0000-0000-000000000009');
  reset role;
  select id into att from public.mcq_attempts where exam_id = 'e0000000-0000-0000-0000-000000000009' and user_id = 'a0000000-0000-0000-0000-0000000000a1';
  set local role authenticated;
  perform public.submit_exam(att, '{}'::jsonb);
  r := public.exam_review(att);
  reset role;
  perform pg_temp.t('D2 review_mode after_end: not available while the exam window is open', (r->>'ok')::boolean and not (r->>'available')::boolean);

  -- ranking: enrolled sees the course exam ranking, non-enrolled gets nothing
  set local role authenticated;
  select count(*) into n from public.exam_ranking('e0000000-0000-0000-0000-000000000005');
  reset role;
  perform pg_temp.t('D3 enrolled student sees the course exam ranking', n = 1);
  perform set_config('request.jwt.claim.sub','a0000000-0000-0000-0000-0000000000b1', true);
  set local role authenticated;
  select count(*) into n from public.exam_ranking('e0000000-0000-0000-0000-000000000005');
  reset role;
  perform pg_temp.t('D4 non-enrolled student gets an empty ranking for a course exam', n = 0);

  -- RLS on the table itself
  set local role authenticated;
  select count(*) into n from public.mcq_exams where audience = 'course';
  select count(*) into own_n from public.mcq_exams where title = 'legacy-unscheduled';
  reset role;
  perform pg_temp.t('D5 direct table read: non-enrolled student sees no course exams, no unscheduled legacy exam', n = 0 and own_n = 0);
  perform set_config('request.jwt.claim.sub','a0000000-0000-0000-0000-0000000000a1', true);
  set local role authenticated;
  select count(*) into n from public.mcq_exams where audience = 'course';
  reset role;
  perform pg_temp.t('D6 direct table read: enrolled student sees only own-course exams (course-open, course-up)', n = 2);
  perform set_config('request.jwt.claim.sub','a0000000-0000-0000-0000-000000000001', true);
  set local role authenticated;
  select count(*) into n from public.mcq_exams;
  reset role;
  perform pg_temp.t('D7 admin sees every exam', n >= 11);
end $$;

-- =====================================================================================================================
-- E. delete guard, schedule lock, public site, admin list, grants
-- =====================================================================================================================
do $$
declare m text; r jsonb; n int; x jsonb;
begin
  begin
    delete from public.mcq_exams where id = 'e0000000-0000-0000-0000-000000000005';
    m := 'no error';
  exception when others then m := sqlerrm; end;
  perform pg_temp.t('E1 an exam with submitted results cannot be deleted (' || m || ')', m like 'Cannot delete: this exam already has submitted results%');

  begin
    update public.mcq_exams set starts_at = now() + interval '5 hours', ends_at = now() + interval '6 hours' where id = 'e0000000-0000-0000-0000-000000000001';
    m := 'no error';
  exception when others then m := sqlerrm; end;
  perform pg_temp.t('E2 start time is locked once students have started (' || m || ')', m like 'Cannot change the start time or duration after students have started%');

  update public.mcq_exams set ends_at = ends_at + interval '30 minutes' where id = 'e0000000-0000-0000-0000-000000000001';
  perform pg_temp.t('E3 the end time can still be extended after students have started', true);

  delete from public.mcq_exams where id = 'e0000000-0000-0000-0000-000000000002';
  perform pg_temp.t('E4 an exam without results can be deleted', not exists (select 1 from public.mcq_exams where id = 'e0000000-0000-0000-0000-000000000002'));

  -- public site (anonymous): no course exam titles
  set local role anon;
  r := public.get_public_site();
  reset role;
  perform pg_temp.t('E5 anonymous get_public_site lists public exams only (no course exams)',
    jsonb_typeof(r->'mcq_exams') = 'array'
    and not exists (select 1 from jsonb_array_elements(r->'mcq_exams') e where e->>'audience' <> 'public' or e->>'title' like 'course-%')
    and exists (select 1 from jsonb_array_elements(r->'mcq_exams') e where e->>'title' = 'pub-open'));

  -- admin list
  perform set_config('request.jwt.claim.sub','a0000000-0000-0000-0000-000000000001', true);
  set local role authenticated;
  r := public.admin_exam_list();
  reset role;
  perform pg_temp.t('E6 admin_exam_list: statuses draft/scheduled/running/finished',
    (select array_agg(distinct e->>'status' order by e->>'status') from jsonb_array_elements(r->'exams') e) = array['draft','finished','running','scheduled']);
  select e into x from jsonb_array_elements(r->'exams') e where e->>'title' = 'course-open';
  perform pg_temp.t('E7 admin_exam_list: course title, question and result counts', x->>'course_title' = 'Course One' and (x->>'question_count')::int = 1 and (x->>'submitted_count')::int = 1);
  perform pg_temp.t('E8 admin_exam_list: course picker list', jsonb_array_length(r->'courses') >= 2);
  select e into x from jsonb_array_elements(r->'exams') e where e->>'title' = 'legacy-unscheduled';
  perform pg_temp.t('E9 a published exam with no schedule shows as draft', x->>'status' = 'draft');

  perform set_config('request.jwt.claim.sub','a0000000-0000-0000-0000-0000000000a1', true);
  set local role authenticated;
  begin perform public.admin_exam_list(); m := 'no error'; exception when others then m := sqlstate; end;
  reset role;
  perform pg_temp.t('E10 a student cannot call admin_exam_list (' || m || ')', m = '42501');
end $$;

do $$
begin
  perform pg_temp.t('F1 anon cannot execute get_mcq_catalog / start_exam / admin_exam_list / exam_review / exam_ranking',
    not has_function_privilege('anon','public.get_mcq_catalog()','execute')
    and not has_function_privilege('anon','public.start_exam(uuid)','execute')
    and not has_function_privilege('anon','public.admin_exam_list()','execute')
    and not has_function_privilege('anon','public.exam_review(uuid)','execute')
    and not has_function_privilege('anon','public.exam_ranking(uuid)','execute'));
  perform pg_temp.t('F2 authenticated can execute the student RPCs',
    has_function_privilege('authenticated','public.get_mcq_catalog()','execute')
    and has_function_privilege('authenticated','public.start_exam(uuid)','execute')
    and has_function_privilege('authenticated','public.exam_review(uuid)','execute'));
  perform pg_temp.t('F3 internal helpers and trigger functions are not callable by API roles',
    not has_function_privilege('authenticated','public.mcq_exam_access(public.mcq_exams,uuid)','execute')
    and not has_function_privilege('authenticated','public.mcq_exam_status(public.mcq_exams)','execute')
    and not has_function_privilege('authenticated','public.mcq_schedule_guard()','execute')
    and not has_function_privilege('authenticated','public.mcq_delete_guard()','execute')
    and not has_function_privilege('anon','public.mcq_exam_access(public.mcq_exams,uuid)','execute'));
  perform pg_temp.t('F4 answer keys still unreadable to students',
    not has_table_privilege('anon','public.mcq_answer_keys','select'));
end $$;

rollback;
