-- ============================================================================================
-- step30 (v18): Google-only LOCKDOWN — hard enforcement of "Google OAuth is the ONLY auth method"
-- Run once in Supabase -> SQL Editor, after step29. Safe to re-run.
--
-- What it changes (and why)
--   1. google_only_signup trigger   v17 rejected only the 'email' / 'phone' providers and let
--                                   EVERYTHING else through (anonymous sign-ins included!). From
--                                   now on ONLY provider = 'google' can create a row in auth.users:
--                                   email/phone/anonymous sign-ups, dashboard-created password users
--                                   and every other OAuth provider are rejected at the database.
--                                   With no password user able to exist, a direct
--                                   POST /auth/v1/token?grant_type=password can never succeed — there
--                                   is nothing to log in as. (Disable the Email provider in the
--                                   Supabase Auth dashboard as well — see GOOGLE_ONLY_SETUP.md.)
--   2. login_email() + login_throttle dropped   the phone -> e-mail lookup that the old password
--                                   login used (v17 had only revoked it). Legacy, no users to migrate.
--   3. protect_role relaxed for the SQL editor   v17's trigger made `update profiles set role='admin'`
--                                   impossible even from the SQL editor (auth.uid() is null there, so
--                                   "not is_admin()" was true). Now a role change is allowed when
--                                   auth.uid() is null (SQL editor / service role only) and still
--                                   blocked for every signed-in client — no self-promotion possible.
--                                   This is the documented way to PROMOTE AN ADMIN (see step 5 note).
--   4. admin_whoami()               the RPC the admin panel calls right after Google sign-in. The
--                                   unlock decision for the admin console is now made on the server —
--                                   a plain student session gets ok:false and stays locked out.
--                                   (Every admin RPC keeps its own has_role(...) check; table RLS
--                                   keeps requiring is_admin().)
--
-- How an admin is created from now on (no password users, no trigger disabling):
--   1. Sign in once on the site with the Google account that should become admin (creates the
--      auth.users row + a student profile).
--   2. In the SQL editor run:  update public.profiles set role = 'admin' where email = 'that@gmail.com';
--   3. Sign in to /admin/index.html with the same Google account — admin_whoami now says ok.
-- ============================================================================================

-- ---------- 1) ONLY Google may create a user ----------
create or replace function public.google_only_signup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- default-deny: every provider except 'google' (email, phone, anonymous, ...) is rejected.
  if coalesce(new.raw_app_meta_data->>'provider', '') is distinct from 'google' then
    raise exception 'Sign up is only available with Google' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists google_only_signup on auth.users;
create trigger google_only_signup before insert on auth.users
  for each row execute function public.google_only_signup();

-- ---------- 2) remove the password-login plumbing for good ----------
drop function if exists public.login_email(text, text);
drop table if exists public.login_throttle;

-- ---------- 3) role changes: SQL editor yes, signed-in clients no ----------
create or replace function public.protect_role() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role is distinct from old.role
     and auth.uid() is not null                    -- SQL editor / service role run without a user JWT
     and not public.is_admin() then
    raise exception 'role can only be changed by an admin';
  end if;
  return new;
end $$;

-- ---------- 4) server-side admin verification for the admin panel ----------
create or replace function public.admin_whoami() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'ok',    public.has_role(array['admin']),
    'uid',   auth.uid(),
    'role',  (select role  from public.profiles where id = auth.uid()),
    'name',  (select name  from public.profiles where id = auth.uid()),
    'email', (select email from public.profiles where id = auth.uid())
  );
$$;
revoke all on function public.admin_whoami() from public, anon;
grant execute on function public.admin_whoami() to authenticated;

-- ---------- checks you can run after applying ----------
-- select has_function_privilege('anon', 'public.admin_whoami()', 'execute') as anon_can;          -- must be false
-- select has_function_privilege('anon', 'public.login_email(text,text)', 'execute') as exists_;   -- must be false
-- insert into auth.users(id, email, raw_app_meta_data)                                            -- must fail with
--   values (gen_random_uuid(), 'x@y.com', '{"provider":"email","providers":["email"]}'::jsonb);   -- 'Sign up is only available with Google'
