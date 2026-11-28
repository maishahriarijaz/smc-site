-- Step 31: API role privileges (RLS still enforces every row) + profile e-mail lock.
--
-- New Supabase projects no longer hand anon/authenticated table privileges by default
-- (the public-schema default ACL is only Dxtm). The site and the admin panel talk to
-- PostgREST directly for profiles, reviews, orders, CMS tables and gateway settings,
-- so without these grants every direct query fails with 42501 even though the RLS
-- policies are correct. Function grants from the earlier steps are unaffected.
--
-- Run once after step30; safe to re-run.

grant usage on schema public to anon, authenticated;

-- signed-in users: table privileges; RLS policies decide which rows they may touch
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- anonymous visitors: read-only on public content; RLS hides drafts/hidden rows.
-- (public writes go through the SECURITY DEFINER RPCs, never direct table access)
grant select on
  public.batches, public.teachers, public.courses, public.books, public.marathons,
  public.testimonials, public.routine_items, public.site_settings, public.course_teachers,
  public.mcq_exams
to anon;

-- keep the same privileges for tables/sequences added later
alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public
  grant usage, select on sequences to authenticated;

-- profiles.email mirrors the verified Google e-mail (auth.users.email). A signed-in
-- client can never change it; the auth.users -> profiles sync trigger runs without a
-- user JWT (auth.uid() is null) and is therefore still allowed.
create or replace function public.protect_profile_email() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.email is distinct from old.email and auth.uid() is not null then
    new.email := old.email;
  end if;
  return new;
end $$;

drop trigger if exists profiles_protect_email on public.profiles;
create trigger profiles_protect_email before update on public.profiles
  for each row execute function public.protect_profile_email();

revoke all on function public.protect_profile_email() from public, anon, authenticated;
