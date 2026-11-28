-- Step 7: server-side exams, coupons, student controls, admin roles.
-- Run after steps 1-6 in the Supabase SQL editor. Names are prefixed to avoid clashing with step1's `exams`.

-- 1) Admin roles: admin (all), editor (content), support (students/orders)
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('student','admin','editor','support'));
create or replace function public.has_role(r text[]) returns boolean
  language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = any(r));
$$;

-- 2) Student controls: block, device limit, exam identity (class + roll + PIN hash)
create table if not exists public.student_flags (
  user_id uuid primary key references auth.users on delete cascade,
  blocked boolean not null default false,
  device_limit int not null default 2,
  class_name text, roll text, pin_hash text,
  unique (class_name, roll)
);
create table if not exists public.student_devices (
  user_id uuid references auth.users on delete cascade,
  device_id text, last_seen timestamptz default now(),
  primary key (user_id, device_id)
);
create or replace function public.register_device(p_device text) returns jsonb
  language plpgsql security definer set search_path = public as $$
declare f public.student_flags; n int;
begin
  select * into f from student_flags where user_id = auth.uid();
  if f.blocked then return jsonb_build_object('ok', false, 'msg', 'অ্যাকাউন্ট ব্লক করা আছে'); end if;
  insert into student_devices(user_id, device_id) values (auth.uid(), p_device)
    on conflict (user_id, device_id) do update set last_seen = now();
  select count(*) into n from student_devices where user_id = auth.uid();
  if n > coalesce(f.device_limit, 2) then
    delete from student_devices where user_id = auth.uid() and device_id = p_device;
    return jsonb_build_object('ok', false, 'msg', 'ডিভাইস লিমিট শেষ');
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- 3) Coupons with expiry and usage limits
create table if not exists public.coupons (
  code text primary key, percent int check (percent between 1 and 100), flat int,
  expires_at timestamptz, max_uses int, per_user int not null default 1,
  active boolean not null default true, used int not null default 0
);
create table if not exists public.coupon_uses (
  id bigserial primary key, code text references public.coupons, user_id uuid, used_at timestamptz default now()
);
create or replace function public.validate_coupon(p_code text, p_price int) returns jsonb
  language plpgsql security definer set search_path = public as $$
declare c public.coupons; d int;
begin
  select * into c from coupons where code = upper(trim(p_code)) and active;
  if not found then return jsonb_build_object('ok', false, 'msg', 'কুপন সঠিক নয়'); end if;
  if c.expires_at is not null and c.expires_at < now() then return jsonb_build_object('ok', false, 'msg', 'কুপনের মেয়াদ শেষ'); end if;
  if c.max_uses is not null and c.used >= c.max_uses then return jsonb_build_object('ok', false, 'msg', 'কুপনের লিমিট শেষ'); end if;
  if (select count(*) from coupon_uses where code = c.code and user_id = auth.uid()) >= c.per_user then
    return jsonb_build_object('ok', false, 'msg', 'এই কুপন আগেই ব্যবহার করা হয়েছে'); end if;
  d := least(p_price, coalesce(round(p_price * c.percent / 100.0), 0) + coalesce(c.flat, 0));
  return jsonb_build_object('ok', true, 'discount', d, 'msg', 'কুপন প্রয়োগ হয়েছে');
end $$;
-- INTERNAL ONLY: called from create_course_order (step12), which runs as the function owner.
-- It must never be callable from the browser: any signed-in (or anonymous) caller could otherwise
-- burn through any coupon's usage limit. The revoke below removes the default PUBLIC grant.
create or replace function public.redeem_coupon(p_code text) returns void
  language plpgsql security definer set search_path = public as $$
declare k text := upper(trim(p_code));
begin
  -- one atomic statement: the limit is enforced here, not only in validate_coupon
  update coupons set used = used + 1
    where code = k and active and (max_uses is null or used < max_uses);
  if not found then raise exception 'কুপনের লিমিট শেষ'; end if;
  insert into coupon_uses(code, user_id) values (k, auth.uid());
end $$;
revoke all on function public.redeem_coupon(text) from public, anon, authenticated;

-- 4) MCQ exams: answers live in a table students can never read
create table if not exists public.mcq_exams (
  id uuid primary key default gen_random_uuid(), title text not null, class_name text,
  duration_min int not null default 30, max_attempts int not null default 1,
  neg_mark numeric not null default 0, published boolean not null default false,
  starts_at timestamptz, ends_at timestamptz
);
create table if not exists public.mcq_questions (
  id uuid primary key default gen_random_uuid(), exam_id uuid references public.mcq_exams on delete cascade,
  pos int, q text not null, options jsonb not null          -- ["A","B","C","D"]
);
create table if not exists public.mcq_answer_keys (
  question_id uuid primary key references public.mcq_questions on delete cascade, correct int not null
);
create table if not exists public.mcq_attempts (
  id uuid primary key default gen_random_uuid(), exam_id uuid references public.mcq_exams,
  user_id uuid, started_at timestamptz not null default now(), submitted_at timestamptz,
  answers jsonb, score numeric, correct int, wrong int, seconds int
);
alter table public.mcq_exams enable row level security;
alter table public.mcq_questions enable row level security;
alter table public.mcq_answer_keys enable row level security;
alter table public.mcq_attempts enable row level security;
alter table public.coupons enable row level security;
alter table public.coupon_uses enable row level security;
alter table public.student_flags enable row level security;
alter table public.student_devices enable row level security;

create policy exams_read on public.mcq_exams for select using (published);
create policy exams_admin on public.mcq_exams for all using (has_role(array['admin','editor'])) with check (has_role(array['admin','editor']));
create policy q_admin on public.mcq_questions for all using (has_role(array['admin','editor'])) with check (has_role(array['admin','editor']));
create policy key_admin on public.mcq_answer_keys for all using (has_role(array['admin','editor'])) with check (has_role(array['admin','editor']));
create policy att_own on public.mcq_attempts for select using (user_id = auth.uid() or has_role(array['admin','support']));
create policy coupons_admin on public.coupons for all using (has_role(array['admin'])) with check (has_role(array['admin']));
create policy cuse_admin on public.coupon_uses for select using (has_role(array['admin']));
create policy flags_admin on public.student_flags for all using (has_role(array['admin','support'])) with check (has_role(array['admin','support']));
create policy dev_admin on public.student_devices for all using (has_role(array['admin','support']));
-- students get no direct access to questions/keys: only through the functions below

create or replace function public.start_exam(p_exam uuid) returns jsonb
  language plpgsql security definer set search_path = public as $$
declare e public.mcq_exams; a uuid; n int;
begin
  select * into e from mcq_exams where id = p_exam and published
    and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at >= now());
  if not found then return jsonb_build_object('ok', false, 'msg', 'পরীক্ষা চালু নেই'); end if;
  if exists (select 1 from student_flags where user_id = auth.uid() and blocked) then
    return jsonb_build_object('ok', false, 'msg', 'অ্যাকাউন্ট ব্লক করা আছে'); end if;
  select count(*) into n from mcq_attempts where exam_id = p_exam and user_id = auth.uid();
  if n >= e.max_attempts then return jsonb_build_object('ok', false, 'msg', 'চেষ্টার লিমিট শেষ'); end if;
  insert into mcq_attempts(exam_id, user_id) values (p_exam, auth.uid()) returning id into a;
  return jsonb_build_object('ok', true, 'attempt', a, 'duration_min', e.duration_min, 'started_at', now(),
    'questions', (select jsonb_agg(jsonb_build_object('id', id, 'q', q, 'options', options) order by pos)
                  from mcq_questions where exam_id = p_exam));
end $$;

create or replace function public.submit_exam(p_attempt uuid, p_answers jsonb) returns jsonb
  language plpgsql security definer set search_path = public as $$
declare at public.mcq_attempts; e public.mcq_exams; c int := 0; w int := 0; k record; given text; s numeric;
begin
  select * into at from mcq_attempts where id = p_attempt and user_id = auth.uid() and submitted_at is null;
  if not found then return jsonb_build_object('ok', false, 'msg', 'চেষ্টা পাওয়া যায়নি'); end if;
  select * into e from mcq_exams where id = at.exam_id;
  if now() > at.started_at + make_interval(mins => e.duration_min) + interval '30 seconds' then
    p_answers := '{}'::jsonb;                                  -- timed out: server ignores late answers
  end if;
  for k in select q.id, a.correct from mcq_questions q join mcq_answer_keys a on a.question_id = q.id where q.exam_id = e.id loop
    given := p_answers ->> k.id::text;
    if given is not null then if given::int = k.correct then c := c + 1; else w := w + 1; end if; end if;
  end loop;
  s := c - w * e.neg_mark;
  update mcq_attempts set submitted_at = now(), answers = p_answers, score = s, correct = c, wrong = w,
    seconds = extract(epoch from now() - started_at)::int where id = p_attempt;
  return jsonb_build_object('ok', true, 'score', s, 'correct', c, 'wrong', w);
end $$;

create or replace function public.exam_ranking(p_exam uuid) returns table(rank bigint, name text, score numeric, seconds int)
  language sql stable security definer set search_path = public as $$
  select rank() over (order by a.score desc, a.seconds), coalesce(p.name, 'Student'), a.score, a.seconds
  from (select distinct on (user_id) * from mcq_attempts where exam_id = p_exam and submitted_at is not null
        order by user_id, score desc) a left join profiles p on p.id = a.user_id order by 1 limit 100;
$$;
create or replace function public.my_exam_results() returns setof public.mcq_attempts
  language sql stable security definer set search_path = public as $$
  select * from mcq_attempts where user_id = auth.uid() and submitted_at is not null order by submitted_at desc;
$$;
-- redeem_coupon is deliberately NOT granted (internal only, see above)
-- validate_coupon: signed-in users only (the default PUBLIC grant is removed; step18 adds the guess limit)
revoke all on function public.validate_coupon(text, int) from public, anon;
grant execute on function public.start_exam, public.submit_exam, public.exam_ranking, public.my_exam_results,
  public.validate_coupon, public.register_device to authenticated;
revoke all on function public.redeem_coupon(text) from public, anon, authenticated;   -- also covers a re-run
