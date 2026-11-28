-- ============================================================
-- Step 45: v33.1 Security & Exam Integrity Hardening (v33.3: split — v33.2 parts moved to step46)
-- Idempotent / safe to re-run. Run AFTER step44, then run step46.
-- WARNING: if you ever re-run step45 later, run step46 again right after it (step45 holds the older
--          start_exam()/submit_exam() that step46 replaces).
-- Fixes:
--   H-01: Enforce class eligibility inside start_exam() + exams_read RLS + lock profiles.cls after onboarding
--         (uses auth.uid() in protect_profile_cls() and blocks class changes in complete_onboarding())
--   H-03: Make redeem_coupon() atomic with row lock (FOR UPDATE) + advisory lock + per_user check
--   H-06: Enforce strict deadline in submit_exam() (no 30s post-deadline answer changes)
-- ============================================================

-- 1) H-01a: Prevent students from changing profiles.cls after onboarding (even via SECURITY DEFINER RPCs)
create or replace function public.protect_profile_cls()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if old.onboarded_at is not null
       and nullif(btrim(coalesce(old.cls, '')), '') is not null
       and new.cls is distinct from old.cls then
      raise exception 'permission_denied: ক্লাস পরিবর্তন করতে অ্যাডমিনের সাথে যোগাযোগ করুন' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

-- trigger function: nobody needs to (or can usefully) call it directly
revoke all on function public.protect_profile_cls() from public, anon, authenticated;

drop trigger if exists trg_protect_profile_cls on public.profiles;
create trigger trg_protect_profile_cls
  before update on public.profiles
  for each row execute function public.protect_profile_cls();

-- 1b) H-01a-fix: Harden complete_onboarding() so onboarded students cannot switch cls by re-calling it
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

  perform set_config('smc.onb', '1', true);          -- lets protect_onboarded() through (this transaction only)
  begin
    update public.profiles
       set name = nm, phone = ph, division = dv, dist = di, cls = cl,
           onboarded_at = coalesce(onboarded_at, now()), terms_accepted_at = coalesce(terms_accepted_at, now())
     where id = uid;
  exception when unique_violation then
    raise exception 'this phone number is already registered' using errcode = '23505';
  end;
  if not found then raise exception 'profile not found' using errcode = 'P0002'; end if;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.complete_onboarding(text, text, text, text, text, boolean) from public, anon;
grant execute on function public.complete_onboarding(text, text, text, text, text, boolean) to authenticated;

-- 2) H-01b: Restrict mcq_exams SELECT RLS to eligible students (and admins/editors/support)
drop policy if exists exams_read on public.mcq_exams;
create policy exams_read on public.mcq_exams
  for select to authenticated
  using (
    public.has_role(array['admin', 'editor', 'support'])
    or (
      published
      and (
        nullif(btrim(coalesce(class_name, '')), '') is null
        or lower(btrim(class_name)) = lower(btrim(coalesce(
          (select cls from public.profiles where id = auth.uid()), ''
        )))
      )
    )
  );

-- 3) H-01c: Enforce class eligibility inside start_exam()
create or replace function public.start_exam(p_exam uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e public.mcq_exams; n int; me uuid := auth.uid(); dl timestamptz; at_row mcq_attempts;
        v_order uuid[]; v_cls text;
begin
  if me is null then return jsonb_build_object('ok', false, 'code', 'auth', 'msg', 'লগইন করুন'); end if;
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

revoke all on function public.start_exam(uuid) from public, anon;
grant execute on function public.start_exam(uuid) to authenticated;

-- 4) H-06: Strict deadline in submit_exam() (no 30s window to submit modified answers)
create or replace function public.submit_exam(p_attempt uuid, p_answers jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a mcq_attempts; e mcq_exams; r record; s numeric; late boolean;
begin
  select * into a from mcq_attempts where id = p_attempt and user_id = auth.uid() and submitted_at is null for update;
  if not found then return jsonb_build_object('ok', false, 'msg', 'চেষ্টা পাওয়া যায়নি'); end if;
  select * into e from mcq_exams where id = a.exam_id;
  late := now() > mcq_deadline(e, a);
  -- timed out: the server ignores late answers and grades only what was autosaved before the deadline
  if late then p_answers := coalesce(a.draft, '{}'::jsonb); end if;
  select * into r from mcq_grade(e.id, p_answers);
  s := mcq_score(e, r.correct, r.wrong);
  update mcq_attempts set submitted_at = now(), answers = case when jsonb_typeof(p_answers) = 'object' then p_answers else '{}'::jsonb end,
    score = s, correct = r.correct, wrong = r.wrong, skipped = r.skipped, total = r.total,
    seconds = least(extract(epoch from now() - started_at), e.duration_min * 60)::int where id = p_attempt;
  return jsonb_build_object('ok', true, 'score', s, 'correct', r.correct, 'wrong', r.wrong, 'skipped', r.skipped,
    'total', r.total, 'late', late);
end $$;

revoke all on function public.submit_exam(uuid, jsonb) from public, anon;
grant execute on function public.submit_exam(uuid, jsonb) to authenticated;

-- 5) H-03: Atomic redeem_coupon() with row lock + advisory lock + per_user limit check
create or replace function public.redeem_coupon(p_code text) returns void
language plpgsql security definer set search_path = public as $$
declare k text := upper(trim(coalesce(p_code, ''))); c public.coupons; uid uuid := auth.uid();
begin
  if uid is null then raise exception 'লগইন করুন'; end if;
  perform pg_advisory_xact_lock(hashtext(uid::text || ':' || k));

  select * into c from public.coupons where code = k for update;
  if not found or not c.active then raise exception 'কুপন সঠিক নয়'; end if;
  if c.expires_at is not null and c.expires_at < now() then raise exception 'কুপনের মেয়াদ শেষ'; end if;
  if c.max_uses is not null and c.used >= c.max_uses then raise exception 'কুপনের লিমিট শেষ'; end if;
  if (select count(*) from public.coupon_uses where code = k and user_id = uid) >= c.per_user then
    raise exception 'এই কুপন আগেই ব্যবহার করা হয়েছে';
  end if;

  update public.coupons set used = used + 1 where code = k;
  insert into public.coupon_uses(code, user_id) values (k, uid);
end $$;

revoke all on function public.redeem_coupon(text) from public, anon, authenticated;
