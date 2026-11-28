-- ============================================================
-- Shafik Math Care — Step 3: Student dashboard (Supabase / Postgres)
-- Run once in: Supabase Dashboard > SQL Editor  (after Steps 1 and 2)
-- Safe to re-run.
--
-- Adds:  profile notification prefs + streak date, dashboard banners (per batch),
--        exam_results, phone+password login helper (rate limited),
--        get_my_dashboard() = one call for the whole logged-in dashboard,
--        touch_streak(), pub.dashboard / pub.invoice / pub.support settings.
-- Fixes: announcements were readable by every signed-in student (any course/batch);
--        course exams (with their exam_url) were readable by anyone.
-- ============================================================

-- ---------- 1. profile extras ----------
alter table public.profiles
  add column if not exists notif jsonb not null default '{"cls":true,"exam":true,"offer":false,"sms":true}'::jsonb,
  add column if not exists last_active date;

-- ---------- 2. batches that belong to the signed-in student ----------
-- = the batch named in their profile class + the batch of every course they own
create or replace function public.my_batch_ids() returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct x), '{}') from (
    select b.id as x from public.batches b join public.profiles p on p.cls = b.name where p.id = auth.uid()
    union
    select c.batch_id from public.enrollments e join public.courses c on c.id = e.course_id
      where e.user_id = auth.uid() and c.batch_id is not null
  ) s;
$$;
revoke all on function public.my_batch_ids() from public;
grant execute on function public.my_batch_ids() to authenticated;

-- ---------- 3. new tables ----------
create table if not exists public.dashboard_banners (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid references public.batches(id) on delete cascade,   -- null = every student
  title text, body text not null, link_label text, link_url text,
  active boolean not null default true, sort int not null default 0,
  created_at timestamptz not null default now()
);
-- Filled by your exam system with the service-role key (it bypasses RLS); students can only read their own.
create table if not exists public.exam_results (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  exam_id uuid references public.exams(id) on delete set null,
  title text not null, score numeric not null, total numeric not null check (total > 0),
  taken_at timestamptz not null default now()
);
create index if not exists exam_results_user_idx on public.exam_results (user_id, taken_at desc);
-- phone-login throttle (no policies on purpose: only the function below touches it)
create table if not exists public.login_attempts (
  phone text primary key, fails int not null default 0, until timestamptz
);

alter table public.dashboard_banners enable row level security;
alter table public.exam_results      enable row level security;
alter table public.login_attempts    enable row level security;

drop policy if exists banners_read  on public.dashboard_banners;
drop policy if exists banners_admin on public.dashboard_banners;
create policy banners_read on public.dashboard_banners for select using (
  public.is_admin() or (auth.uid() is not null and active and (batch_id is null or batch_id = any (public.my_batch_ids()))));
create policy banners_admin on public.dashboard_banners for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists results_read  on public.exam_results;
drop policy if exists results_admin on public.exam_results;
create policy results_read  on public.exam_results for select using (user_id = auth.uid() or public.is_admin());
create policy results_admin on public.exam_results for all using (public.is_admin()) with check (public.is_admin());

drop trigger if exists banners_audit on public.dashboard_banners;
create trigger banners_audit after insert or update or delete on public.dashboard_banners
  for each row execute function public.audit();

-- ---------- 4. tighten Step 1 policies ----------
-- announcements: everyone / own batch / own course only
drop policy if exists ann_read on public.announcements;
create policy ann_read on public.announcements for select using (
  public.is_admin() or (auth.uid() is not null and (
    (course_id is null and batch_id is null)
    or (course_id is not null and public.has_course_access(course_id))
    or (batch_id is not null and batch_id = any (public.my_batch_ids())))));

-- exams: public exams for all; course exams (and their link) only for enrolled students
drop policy if exists exam_read on public.exams;
create policy exam_read on public.exams for select using (
  public.is_admin() or (status = 'live' and (kind = 'public' or (course_id is not null and public.has_course_access(course_id)))));

-- reviews: a student may edit their own review (it goes back to 'pending' for re-approval)
drop policy if exists rev_own_update on public.reviews;
create policy rev_own_update on public.reviews for update
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and status = 'pending' and public.has_course_access(course_id));

-- ---------- 5. login by phone number + password ----------
-- Returns the account's email ONLY when the password is right (so it leaks nothing),
-- and locks a phone for 5 minutes after 5 wrong tries. The site then signs in with that email.
create or replace function public.login_email(p_phone text, p_password text) returns text
language plpgsql security definer set search_path = public, auth, extensions as $$
declare v_email text; v_hash text; a public.login_attempts;
begin
  select * into a from public.login_attempts where phone = p_phone;
  if found and a.until is not null and a.until > now() then
    raise exception 'locked' using errcode = 'P0001';
  end if;
  select u.email, u.encrypted_password into v_email, v_hash
    from public.profiles p join auth.users u on u.id = p.id where p.phone = p_phone;
  if v_hash is not null and v_hash = crypt(p_password, v_hash) then
    delete from public.login_attempts where phone = p_phone;
    return v_email;
  end if;
  if v_hash is not null then            -- only count real accounts (no table spam for random numbers)
    insert into public.login_attempts (phone, fails) values (p_phone, 1)
    on conflict (phone) do update set
      fails = case when public.login_attempts.fails + 1 >= 5 then 0 else public.login_attempts.fails + 1 end,
      until = case when public.login_attempts.fails + 1 >= 5 then now() + interval '5 minutes' else null end;
  end if;
  return null;
end $$;
revoke all on function public.login_email(text, text) from public;
grant execute on function public.login_email(text, text) to anon, authenticated;

-- ---------- 6. daily streak ----------
create or replace function public.touch_streak() returns int
language plpgsql security definer set search_path = public as $$
declare p public.profiles; today date := (now() at time zone 'Asia/Dhaka')::date; n int;
begin
  select * into p from public.profiles where id = auth.uid();
  if not found then return 0; end if;
  if p.last_active = today then return p.streak; end if;
  n := case when p.last_active = today - 1 then p.streak + 1 else 1 end;
  update public.profiles set streak = n, last_active = today where id = auth.uid();
  return n;
end $$;
revoke all on function public.touch_streak() from public;
grant execute on function public.touch_streak() to authenticated;

-- ---------- 6b. keep profiles.email in step with the login email ----------
create or replace function public.sync_profile_email() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.profiles set email = new.email where id = new.id;
  return new;
end $$;
drop trigger if exists on_auth_user_email_changed on auth.users;
create trigger on_auth_user_email_changed after update of email on auth.users
  for each row when (old.email is distinct from new.email) execute function public.sync_profile_email();

-- ---------- 7. one call for the whole dashboard ----------
create or replace function public.get_my_dashboard() returns jsonb
language sql stable security definer set search_path = public as $$
with me as (select * from public.profiles where id = auth.uid()),
own as (select c.* from public.enrollments e join public.courses c on c.id = e.course_id
        where e.user_id = auth.uid() and c.status = 'published')
select jsonb_build_object(
  'profile', (select jsonb_build_object('id', id, 'name', name, 'phone', phone, 'email', email, 'cls', cls,
                'school', school, 'division', division, 'dist', dist, 'streak', streak, 'notif', notif,
                'role', role, 'created_at', created_at) from me),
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
    from public.routine_items r where r.course_id is null or r.course_id in (select id from own)), '[]'::jsonb),
  'banners', coalesce((select jsonb_agg(jsonb_build_object('title', b.title, 'body', b.body,
      'link_label', b.link_label, 'link_url', b.link_url) order by b.sort, b.created_at)
    from public.dashboard_banners b
    where b.active and (b.batch_id is null or b.batch_id = any (public.my_batch_ids()))), '[]'::jsonb),
  'announcements', coalesce((select jsonb_agg(x) from (
      select jsonb_build_object('id', a.id, 'text', a.text, 'course_id', a.course_id, 'pinned', a.pinned,
             'created_at', a.created_at) as x
      from public.announcements a
      where (a.course_id is null and a.batch_id is null)
         or (a.course_id is not null and a.course_id in (select id from own))
         or (a.batch_id is not null and a.batch_id = any (public.my_batch_ids()))
      order by a.pinned desc, a.created_at desc limit 30) s), '[]'::jsonb),
  'exams', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'title', e.title, 'kind', e.kind,
      'course_id', e.course_id, 'questions', e.questions, 'mins', e.mins, 'marks', e.marks, 'exam_url', e.exam_url)
      order by e.title)
    from public.exams e where e.status = 'live'
      and (e.kind = 'public' or e.course_id in (select id from own))), '[]'::jsonb),
  'results', coalesce((select jsonb_agg(jsonb_build_object('title', x.title, 'score', x.score, 'total', x.total,
      'taken_at', x.taken_at) order by x.taken_at desc)
    from (select * from public.exam_results where user_id = auth.uid() order by taken_at desc limit 50) x), '[]'::jsonb),
  'orders', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'type', o.type, 'item', o.item,
      'amount', o.amount, 'method', o.method, 'status', o.status, 'created_at', o.created_at)
      order by o.created_at desc)
    from public.orders o where o.user_id = auth.uid()), '[]'::jsonb)
)
where auth.uid() is not null;
$$;
revoke all on function public.get_my_dashboard() from public;
grant execute on function public.get_my_dashboard() to authenticated;

-- ---------- 8. editable dashboard texts (public-safe: key starts with 'pub.') ----------
-- Edit these in Supabase > Table editor > site_settings (or the admin panel once it is connected).
-- "coupon" is empty on purpose: the student site hides the coupon card until you write an offer here
-- for a coupon that really exists in the coupons table.
insert into public.site_settings (key, value) values
  ('pub.dashboard', $j${
    "welcome": "",
    "coupon": "",
    "menu": {"dash": "Dashboard", "co": "Courses", "cr": "Enrolled Course", "ex": "Public Exams", "od": "Order History", "pr": "My Profile"}
  }$j$::jsonb),
  ('pub.invoice', $j${"name": "Shafik Math Care", "address": "Dhaka, Bangladesh", "logo": ""}$j$::jsonb),
  ('pub.support', $j${"payment_phone": "", "phone": "", "email": "", "hours": ""}$j$::jsonb)
on conflict (key) do nothing;

-- ============================================================
-- Supabase dashboard settings to check (Authentication):
--  * Providers > Email: ON.  "Confirm email": ON for real verification.
--  * Email templates (Confirm signup, Reset password): put {{ .Token }} in the body so the
--    student gets the 6-digit code the site asks for.
--  * (Optional) Providers > Google: ON, to make the Google button work.
-- ============================================================
