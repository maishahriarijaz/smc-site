-- ============================================================
-- Shafik Math Care — Step 1: Foundation (Supabase / Postgres)
-- Run once in: Supabase Dashboard > SQL Editor
-- Covers: profiles & roles, settings, batches, teachers, courses
-- curriculum (course > subject > chapter > lecture), enrollments,
-- orders, progress, announcements, routine, exams, reviews, audit log.
-- ============================================================

create extension if not exists pgcrypto;

-- ---------- profiles (one row per auth user) ----------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'student' check (role in ('student','admin')),
  name text, phone text unique, email text,
  cls text, school text, division text, dist text,
  avatar_url text, streak int not null default 0,
  created_at timestamptz not null default now()
);

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- new signup -> profile row (role is always 'student' here)
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, name, phone)
  values (new.id, new.email,
          coalesce(new.raw_user_meta_data->>'name',''),
          nullif(new.raw_user_meta_data->>'phone',''));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- block self-promotion to admin
create or replace function public.protect_role() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role is distinct from old.role and not public.is_admin() then
    raise exception 'role can only be changed by an admin';
  end if;
  return new;
end $$;
create trigger profiles_protect_role before update on public.profiles
  for each row execute function public.protect_role();

-- ---------- site settings (hero text, phone, shipping, logo...) ----------
create table public.site_settings (
  key text primary key, value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- ---------- batches (SSC 2027, HSC 2028 ...) ----------
create table public.batches (
  id uuid primary key default gen_random_uuid(),
  name text not null unique, sort int not null default 0, active boolean not null default true
);

-- ---------- teachers ----------
create table public.teachers (
  id uuid primary key default gen_random_uuid(),
  name text not null, role text, bio text, avatar_url text,
  color text, sort int not null default 0, active boolean not null default true
);

-- ---------- courses & curriculum ----------
create table public.courses (
  id text primary key,                       -- slug, e.g. 'math-master'
  batch_id uuid references public.batches(id) on delete set null,
  title text not null, cat text, cat_key text,
  banner_h1 text, banner_h2 text, chips text[] default '{}',
  price int not null default 0, old_price int not null default 0,
  enrolled_offset int not null default 0,    -- shown count = offset + real enrollments
  duration text, buy_url text, theme text, thumbnail text,
  includes jsonb not null default '[]', who jsonb not null default '[]',
  status text not null default 'draft' check (status in ('draft','published')),
  sort int not null default 0, created_at timestamptz not null default now()
);
create table public.course_teachers (
  course_id text references public.courses(id) on delete cascade,
  teacher_id uuid references public.teachers(id) on delete cascade,
  primary key (course_id, teacher_id)
);
create table public.subjects (
  id uuid primary key default gen_random_uuid(),
  course_id text not null references public.courses(id) on delete cascade,
  title text not null, sort int not null default 0
);
create table public.chapters (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id) on delete cascade,
  title text not null, sort int not null default 0
);
create table public.lectures (
  id uuid primary key default gen_random_uuid(),
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  title text not null, youtube_url text, pdf_url text, notes text,
  duration_min int, unlock_at timestamptz,
  status text not null default 'draft' check (status in ('draft','published')),
  sort int not null default 0
);

-- ---------- access, orders, progress ----------
create table public.enrollments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  course_id text not null references public.courses(id) on delete cascade,
  source text not null default 'manual' check (source in ('manual','payment')),
  granted_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (user_id, course_id)
);
create table public.orders (
  id text primary key,                       -- TRX / BK id
  user_id uuid references public.profiles(id) on delete set null,
  type text not null check (type in ('course','book')),
  item text not null, course_id text references public.courses(id) on delete set null,
  amount int not null, method text, status text not null default 'pending'
    check (status in ('pending','success','shipped','failed')),
  student_name text, phone text, address text,
  created_at timestamptz not null default now()
);
create table public.lecture_progress (
  user_id uuid not null references public.profiles(id) on delete cascade,
  lecture_id uuid not null references public.lectures(id) on delete cascade,
  done boolean not null default false, last_pos int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, lecture_id)
);

-- ---------- content: notices, routine, exams, reviews ----------
create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  text text not null, course_id text references public.courses(id) on delete cascade,
  batch_id uuid references public.batches(id) on delete cascade,  -- both null = everyone
  pinned boolean not null default false, created_at timestamptz not null default now()
);
create table public.routine_items (
  id uuid primary key default gen_random_uuid(),
  course_id text references public.courses(id) on delete cascade,
  day_idx int not null check (day_idx between 0 and 6),
  time_label text, subject text, kind text, teacher text, live_url text,
  sort int not null default 0
);
create table public.exams (
  id uuid primary key default gen_random_uuid(),
  title text not null, kind text not null default 'public' check (kind in ('public','course')),
  course_id text references public.courses(id) on delete cascade,
  questions int, mins int, marks int, exam_url text,
  status text not null default 'live' check (status in ('live','draft'))
);
create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  course_id text not null references public.courses(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  rating int not null check (rating between 1 and 5), body text,
  status text not null default 'pending' check (status in ('pending','approved','hidden')),
  created_at timestamptz not null default now(),
  unique (course_id, user_id)
);

-- ---------- audit log ----------
create table public.audit_log (
  id bigserial primary key, actor uuid, tbl text, row_id text, action text,
  old_data jsonb, new_data jsonb, at timestamptz not null default now()
);
create or replace function public.audit() returns trigger
language plpgsql security definer set search_path = public as $$
declare r jsonb := to_jsonb(coalesce(new, old));
begin
  insert into public.audit_log(actor,tbl,row_id,action,old_data,new_data)
  values (auth.uid(), tg_table_name, coalesce(r->>'id', r->>'key'), tg_op,
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return coalesce(new, old);
end $$;
do $$ declare t text; begin
  foreach t in array array['courses','lectures','enrollments','orders','site_settings','profiles','reviews'] loop
    execute format('create trigger %I_audit after insert or update or delete on public.%I
                    for each row execute function public.audit()', t, t);
  end loop;
end $$;

-- ---------- course access helper ----------
create or replace function public.has_course_access(cid text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1 from public.enrollments where user_id = auth.uid() and course_id = cid);
$$;

-- ============================================================
-- Row Level Security
-- ============================================================
do $$ declare t text; begin
  foreach t in array array['profiles','site_settings','batches','teachers','courses','course_teachers',
    'subjects','chapters','lectures','enrollments','orders','lecture_progress','announcements',
    'routine_items','exams','reviews','audit_log'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- profiles
create policy p_self_read   on public.profiles for select using (id = auth.uid() or public.is_admin());
create policy p_self_update on public.profiles for update using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

-- public read, admin write (settings, batches, teachers, courses, curriculum shells)
do $$ declare t text; begin
  foreach t in array array['site_settings','batches','teachers','course_teachers','routine_items'] loop
    execute format('create policy %I_read on public.%I for select using (true)', t, t);
    execute format('create policy %I_admin on public.%I for all using (public.is_admin()) with check (public.is_admin())', t, t);
  end loop;
end $$;

create policy courses_read on public.courses for select using (status = 'published' or public.is_admin());
create policy courses_admin on public.courses for all using (public.is_admin()) with check (public.is_admin());

-- curriculum structure visible to enrolled students; lecture content only if enrolled + published + unlocked
create policy subjects_read on public.subjects for select using (public.has_course_access(course_id));
create policy chapters_read on public.chapters for select using (
  exists (select 1 from public.subjects s where s.id = subject_id and public.has_course_access(s.course_id)));
create policy lectures_read on public.lectures for select using (
  public.is_admin() or (status = 'published' and (unlock_at is null or unlock_at <= now()) and
    exists (select 1 from public.chapters c join public.subjects s on s.id = c.subject_id
            where c.id = chapter_id and public.has_course_access(s.course_id))));
create policy subjects_admin on public.subjects for all using (public.is_admin()) with check (public.is_admin());
create policy chapters_admin on public.chapters for all using (public.is_admin()) with check (public.is_admin());
create policy lectures_admin on public.lectures for all using (public.is_admin()) with check (public.is_admin());

-- enrollments & orders: own rows read; only admin writes (payment webhook uses service role)
create policy enr_read  on public.enrollments for select using (user_id = auth.uid() or public.is_admin());
create policy enr_admin on public.enrollments for all using (public.is_admin()) with check (public.is_admin());
create policy ord_read  on public.orders for select using (user_id = auth.uid() or public.is_admin());
create policy ord_admin on public.orders for all using (public.is_admin()) with check (public.is_admin());

-- progress: student owns their own rows
create policy prog_own on public.lecture_progress for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy prog_admin_read on public.lecture_progress for select using (public.is_admin());

-- announcements / exams: readable by all signed-in users, admin writes
create policy ann_read  on public.announcements for select using (auth.uid() is not null);
create policy ann_admin on public.announcements for all using (public.is_admin()) with check (public.is_admin());
create policy exam_read on public.exams for select using (status = 'live' or public.is_admin());
create policy exam_admin on public.exams for all using (public.is_admin()) with check (public.is_admin());

-- reviews: only enrolled students post (pending); public sees approved
create policy rev_read on public.reviews for select using (status = 'approved' or user_id = auth.uid() or public.is_admin());
create policy rev_insert on public.reviews for insert with check (
  user_id = auth.uid() and status = 'pending' and public.has_course_access(course_id));
create policy rev_admin on public.reviews for update using (public.is_admin()) with check (public.is_admin());
create policy rev_del on public.reviews for delete using (public.is_admin());

-- audit log: admin read only (written by trigger)
create policy audit_read on public.audit_log for select using (public.is_admin());

-- ============================================================
-- After running: sign up once on the site, then promote yourself:
--   update public.profiles set role='admin' where email='YOUR_EMAIL';
-- ============================================================
