-- ============================================================================================
-- step29 (v17): Google-only sign-in + mandatory profile onboarding
-- Run once in Supabase -> SQL Editor, after step28. Safe to re-run.
--
-- What it does
--   1. profiles.onboarded_at          the single "this student finished onboarding" flag.
--   2. backfill                       existing students whose profile is already complete (and all
--                                     admins) are marked onboarded, so they are NOT forced through
--                                     the form again. Everyone else must complete it.
--   3. protect_onboarded trigger      a student can never set onboarded_at with a plain PATCH.
--   4. complete_onboarding(...)       the ONLY way to set it. Validates name / phone / division /
--                                     district / class + the terms checkbox on the server, then stamps
--                                     onboarded_at and terms_accepted_at.
--   5. handle_new_user                takes the name + avatar Google provides; phone stays empty.
--   6. google_only_signup trigger     rejects brand-new e-mail / phone sign-ups at the database.
--   7. server-side gate               get_my_curriculum() and create_course_order() refuse a
--                                     student who has not finished onboarding.
--   8. login_email() revoked          the old phone -> e-mail lookup (password login) is gone.
--
-- Admin panel: it keeps its own e-mail + password login (admin/index.html), so do NOT disable the
-- Email provider in Supabase. Step 6 is what stops the public from creating password accounts.
-- ============================================================================================

-- ---------- 1) the flag ----------
alter table public.profiles add column if not exists onboarded_at timestamptz;
alter table public.profiles add column if not exists terms_accepted_at timestamptz;   -- consent given at onboarding

-- ---------- 2) backfill (runs as the SQL-editor role, before the guard trigger below) ----------
update public.profiles
   set onboarded_at = coalesce(created_at, now())
 where onboarded_at is null
   and ( role = 'admin'
         or ( coalesce(btrim(name), '')     <> ''
          and phone is not null and btrim(phone) <> ''
          and coalesce(btrim(cls), '')      <> ''
          and coalesce(btrim(division), '') <> ''
          and coalesce(btrim(dist), '')     <> '' ) );

-- ---------- 3) a client PATCH can never set / clear the flag ----------
create or replace function public.protect_onboarded() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.onboarded_at is distinct from old.onboarded_at
     and auth.uid() is not null                                        -- SQL editor / service role pass
     and coalesce(current_setting('smc.onb', true), '') <> '1'         -- complete_onboarding() passes
     and not public.is_admin() then
    new.onboarded_at := old.onboarded_at;                              -- silently keep the old value
  end if;
  return new;
end $$;
drop trigger if exists protect_onboarded on public.profiles;
create trigger protect_onboarded before update on public.profiles
  for each row execute function public.protect_onboarded();

-- ---------- 4) the only door: complete_onboarding ----------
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
drop function if exists public.complete_onboarding(text, text, text, text, text);   -- older 5-argument draft, if it was ever run
revoke all on function public.complete_onboarding(text, text, text, text, text, boolean) from public, anon;
grant execute on function public.complete_onboarding(text, text, text, text, text, boolean) to authenticated;

-- ---------- 5) new user -> profile row (Google gives name + picture; phone is collected at onboarding) ----------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, name, phone, avatar_url)
  values (new.id, new.email,
          coalesce(nullif(new.raw_user_meta_data->>'name', ''), nullif(new.raw_user_meta_data->>'full_name', ''), ''),
          nullif(new.raw_user_meta_data->>'phone', ''),
          coalesce(nullif(new.raw_user_meta_data->>'avatar_url', ''), nullif(new.raw_user_meta_data->>'picture', '')));
  return new;
end $$;

-- ---------- 6) no new password / phone sign-ups from the public ----------
-- Only the e-mail and phone providers are refused; Google (and anything unexpected) passes, so a
-- wrong guess here can never lock Google users out. To create a NEW admin account later, run
--     alter table auth.users disable trigger google_only_signup;   -- create the admin user
--     alter table auth.users enable  trigger google_only_signup;   -- then switch it back on
create or replace function public.google_only_signup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.raw_app_meta_data->>'provider', '') in ('email', 'phone') then
    raise exception 'Sign up is only available with Google' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists google_only_signup on auth.users;
create trigger google_only_signup before insert on auth.users
  for each row execute function public.google_only_signup();

-- ---------- 7) server-side gate (wrap the two student functions that matter) ----------
create or replace function public.is_onboarded() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin()
      or exists (select 1 from public.profiles where id = auth.uid() and onboarded_at is not null);
$$;
revoke all on function public.is_onboarded() from public, anon;
grant execute on function public.is_onboarded() to authenticated;

-- 7a) course content
do $$
begin
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                  where n.nspname = 'public' and p.proname = 'get_my_curriculum__core') then
    alter function public.get_my_curriculum(text) rename to get_my_curriculum__core;
  end if;
end $$;
revoke all on function public.get_my_curriculum__core(text) from public, anon, authenticated;
create or replace function public.get_my_curriculum(p_course text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_onboarded() then raise exception 'profile_incomplete' using errcode = 'P0001'; end if;
  return public.get_my_curriculum__core(p_course);
end $$;
revoke all on function public.get_my_curriculum(text) from public, anon;
grant execute on function public.get_my_curriculum(text) to authenticated;

-- 7b) enrolling / paying for a course
do $$
begin
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                  where n.nspname = 'public' and p.proname = 'create_course_order__core') then
    alter function public.create_course_order(text, text, text, text) rename to create_course_order__core;
  end if;
end $$;
revoke all on function public.create_course_order__core(text, text, text, text) from public, anon, authenticated;
create or replace function public.create_course_order(p_course text, p_method text, p_phone text, p_code text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.is_onboarded() then
    return jsonb_build_object('ok', false, 'msg', 'প্রোফাইল সম্পূর্ণ করার পর কোর্স কিনতে পারবেন');
  end if;
  return public.create_course_order__core(p_course, p_method, p_phone, p_code);
end $$;
revoke all on function public.create_course_order(text, text, text, text) from public, anon;
grant execute on function public.create_course_order(text, text, text, text) to authenticated;

-- NOTE: if you ever re-run an OLDER step file that re-creates get_my_curriculum or
-- create_course_order, it overwrites the wrapper above. Re-run this file afterwards.

-- ---------- 8) the old phone -> e-mail lookup used only by password login ----------
revoke all on function public.login_email(text, text) from public, anon, authenticated;

-- ---------- 9) a profile can never be emptied once onboarded ----------
create or replace function public.profile_required() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.onboarded_at is not null and new.role = 'student'
     and (coalesce(btrim(new.name), '') = '' or coalesce(btrim(new.phone), '') = ''
          or coalesce(btrim(new.cls), '') = '' or coalesce(btrim(new.division), '') = ''
          or coalesce(btrim(new.dist), '') = '') then
    raise exception 'required profile fields cannot be empty' using errcode = '23514';
  end if;
  return new;
end $$;
drop trigger if exists profile_required on public.profiles;
create trigger profile_required before update on public.profiles
  for each row execute function public.profile_required();

-- ---------- 10) admin student list: same as step25 plus the onboarding flag ----------
create or replace function public.admin_list_students(
  p_limit int default 200, p_offset int default 0, p_search text default null)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare q text := lower(coalesce(trim(p_search), '')); lim int := greatest(least(coalesce(p_limit, 200), 500), 1);
        off int := greatest(coalesce(p_offset, 0), 0);
begin
  if not public.has_role(array['admin','support']) then
    return jsonb_build_object('ok', false, 'msg', 'অনুমতি নেই'); end if;
  return jsonb_build_object('ok', true, 'students', coalesce((
    select jsonb_agg(x order by x.created_at desc) from (
      select p.id, p.name, p.phone, p.email, p.cls, p.school, p.division, p.dist,
             p.avatar_url, p.streak, p.created_at, (p.onboarded_at is not null) as onboarded,
             (u.email_confirmed_at is not null) as verified,
             coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title) order by c.title)
                       from public.enrollments e join public.courses c on c.id = e.course_id
                       where e.user_id = p.id), '[]'::jsonb) as courses,
             (select count(*) from public.enrollments e
                join public.subjects s on s.course_id = e.course_id
                join public.chapters ch on ch.subject_id = s.id
                join public.lectures l on l.chapter_id = ch.id and l.status = 'published'
              where e.user_id = p.id) as lec_total,
             (select count(*) from public.enrollments e
                join public.subjects s on s.course_id = e.course_id
                join public.chapters ch on ch.subject_id = s.id
                join public.lectures l on l.chapter_id = ch.id and l.status = 'published'
                join public.lecture_progress lp on lp.lecture_id = l.id and lp.user_id = p.id and lp.done
              where e.user_id = p.id) as lec_done
      from public.profiles p
      left join auth.users u on u.id = p.id
      where p.role = 'student'
        and (q = '' or lower(coalesce(p.name,'') || ' ' || coalesce(p.phone,'') || ' ' ||
             coalesce(p.email,'') || ' ' || coalesce(p.dist,'') || ' ' || coalesce(p.cls,'')) like '%' || q || '%')
      limit lim offset off
    ) x), '[]'::jsonb));
end $$;
revoke all on function public.admin_list_students(int, int, text) from public, anon;
grant execute on function public.admin_list_students(int, int, text) to authenticated;
