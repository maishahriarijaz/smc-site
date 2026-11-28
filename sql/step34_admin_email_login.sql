-- ============================================================================
-- sql/step34_admin_email_login.sql  (v19)
-- ADMIN e-mail + password login — while the PUBLIC site stays Google-only.
--
-- What this does:
--   1. New table public.admin_login_emails — the allow-list of e-mails that may
--      create an admin account with e-mail + password.
--   2. Replaces the google_only_signup trigger: Google sign-ups always pass;
--      e-mail sign-ups pass ONLY for allow-listed addresses; everything else
--      (phone, anonymous, ...) stays rejected.
--   3. Existing password SIGN-INS are token grants, not sign-ups — an admin who
--      already created their account can always log in with e-mail + password.
--   4. admin_whoami (step30) is unchanged: the panel still unlocks ONLY for
--      profiles.role = 'admin'.
--
-- Safe to re-run. Run ONCE after step33. Then follow the dashboard checklist at
-- the bottom (Email provider ON, Google ON).
-- ============================================================================

-- ---------- 1) allow-list table ----------
create table if not exists public.admin_login_emails (
  email      text primary key,
  note       text,
  created_at timestamptz not null default now()
);

alter table public.admin_login_emails enable row level security;

drop policy if exists admin_login_emails_admin on public.admin_login_emails;
create policy admin_login_emails_admin on public.admin_login_emails
  for all using (public.is_admin()) with check (public.is_admin());

grant usage on schema public to anon, authenticated;
grant select on public.admin_login_emails to authenticated;   -- read is enough; writes go through the SQL editor / dashboard

-- ---------- 2) the relaxed sign-up trigger ----------
create or replace function public.google_only_signup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- Google: always allowed (students + admins who prefer it)
  if coalesce(new.raw_app_meta_data->>'provider', '') = 'google' then
    return new;
  end if;
  -- e-mail: allowed ONLY for the admin allow-list (admin panel's e-mail + password login)
  if coalesce(new.raw_app_meta_data->>'provider', '') = 'email'
     and new.email is not null
     and exists (select 1 from public.admin_login_emails where lower(email) = lower(new.email)) then
    return new;
  end if;
  -- everything else (phone, anonymous, any other provider): rejected
  raise exception 'Sign up is only available with Google (or an allow-listed admin e-mail)' using errcode = '42501';
end $$;
drop trigger if exists google_only_signup on auth.users;
create trigger google_only_signup before insert on auth.users
  for each row execute function public.google_only_signup();

-- ---------- 3) (optional but convenient) auto-promote allow-listed admins ----------
-- UNCOMMENT this block if you want a new allow-listed e-mail sign-up to become an
-- admin WITHOUT the manual SQL step. Keep it commented if you prefer to promote
-- by hand (same flow as Google admins).
--
-- create or replace function public.handle_new_user() returns trigger
-- language plpgsql security definer set search_path = public as $$
-- begin
--   insert into public.profiles (id, email, name, phone, avatar_url, role)
--   values (new.id, new.email,
--           coalesce(nullif(new.raw_user_meta_data->>'name', ''), nullif(new.raw_user_meta_data->>'full_name', ''), ''),
--           nullif(new.raw_user_meta_data->>'phone', ''),
--           coalesce(nullif(new.raw_user_meta_data->>'avatar_url', ''), nullif(new.raw_user_meta_data->>'picture', ''), ''),
--           case when new.email is not null
--                 and exists (select 1 from public.admin_login_emails where lower(email) = lower(new.email))
--                then 'admin' else 'student' end)
--   on conflict (id) do nothing;
--   return new;
-- end $$;

-- ============================================================================
-- HOW TO USE (one-time setup)
-- ============================================================================
-- A) SQL editor: allow your admin e-mail (LOWER-CASE it exactly as you will type it):
--      insert into public.admin_login_emails (email, note)
--      values ('you@example.com', 'main admin')
--      on conflict (email) do nothing;
--
-- B) Supabase dashboard → Authentication → Providers:
--      • Google : ON  (public site keeps Google-only login)
--      • Email  : ON  → "Confirm email" OFF is the simplest (the admin panel says
--        exactly what to do if confirmation is required); if you keep it ON, the
--        admin confirms from the inbox and then signs in.
--      Note: "Allow new users to sign up" stays ON — the trigger above is the
--      gatekeeper, so strangers still cannot create accounts.
--
-- C) Open /admin/index.html:
--      • first time  → "প্রথমবার? সাইন আপ করুন" → e-mail + password → submit
--      • if the optional block in (3) is commented out, run once:
--          update public.profiles set role = 'admin' where email = 'you@example.com';
--      • from then on → sign in with e-mail + password (or Google).
--
-- D) Rate limit (SEC-02): Authentication → Rate Limits → token endpoint ~5-10/min per IP.
--
-- E) To revoke an address from ever SIGNING UP again:
--      delete from public.admin_login_emails where email = 'someone@example.com';
--    (An account that already exists keeps working — remove the panel role instead:
--      update public.profiles set role = 'student' where email = 'someone@example.com';)
-- ============================================================================
