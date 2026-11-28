# SMC v18 — "Google-only lockdown" patch notes

Scope: `smc-site/index.html`, `smc-site/admin/index.html`, `sql/step30_google_only_lockdown.sql` (new),
`GOOGLE_ONLY_SETUP.md`, `README.md`, `smc-site/CHANGELOG.md`.
Build strings: `sites_v18-google-only` / `sites_v18-google-only-admin`.

## Why

v17 made the student site Google-only, but four holes remained:

| # | Hole before v18 | After v18 |
| --- | --- | --- |
| 1 | Admin panel signed in with **e-mail + password** (`grant_type=password`); the admin check was a client-side `GET /profiles?select=role` | Admin lock screen is a Google sign-in button; after the OAuth return the panel calls the new `admin_whoami()` RPC and unlocks **only when the server says `profiles.role='admin'`** |
| 2 | The DB trigger rejected only `email`/`phone` sign-ups — **anonymous** (and any other provider) passed | Trigger is default-deny: ONLY `provider='google'` may create `auth.users` rows. Anonymous sign-ins, dashboard-created password users and any other provider are rejected with `42501` |
| 3 | Legacy password machinery was still live code / DB objects: `login_email()` RPC (revoked but present), `login_throttle` table, the password login/sign-up/forgot handlers + forms in the page source, the e-mail code sheet (`/auth/v1/verify`/`resend`), the password-change flow, the e-mail-change flow (`PUT /auth/v1/user`) | All removed from both files and dropped from the database. Grep-level audit: no `grant_type=password`, `/auth/v1/signup`, `/recover`, `/verify`, `/resend`, `login_email` remains in either HTML file |
| 4 | Demo mode (`localhost`/`?demo=1`) still showed the fake password login box | The password forms / tabs / demo-account box are removed **in every mode**; the Google button explains itself with a toast when there is no server config |

## Site (`index.html`)

* New top-level script `#smc-google-only` (runs in all modes): removes `#au-in`, `#au-up`, `#au-fg`, the login tabs, the "or" divider and the demo-account box; re-points `#register`/`#forgot` to the login view; only the Google button + the onboarding form remain. The v17 versions of `auSet/auSw/auGo` moved here (they are identical), the Supabase module keeps only the server-side parts.
* Deleted dead code: `onLogin` (password grant + `login_email` RPC + local guess-counter `smc.lg`), `onSignup` (`/auth/v1/signup`), `onForgot` (`/auth/v1/recover` + `/auth/v1/verify` + `PUT /auth/v1/user {password}`), `codeSheet` (e-mail OTP), the `enter()` password-session helper, `savePw` (password change), the `verify` e-mail-OTP action, and the profile-page e-mail-change branch (`setEmail`). The e-mail is now never sent from the profile form — it stays the verified Google e-mail.
* Remaining auth surface (grep-verified): `/auth/v1/authorize?provider=google` (sign-in redirect), `/auth/v1/token?grant_type=refresh_token` (session refresh — not a login method), `GET /auth/v1/user` (session restore), `/auth/v1/logout`.

## Admin (`admin/index.html`)

* Lock screen: the e-mail + password form, the eye button and the fail counter are replaced by a single Google sign-in button (`.lk-g`, same design language) + hint text.
* `SMCL.login` (password grant) deleted. Added:
  * `SMCL.google()` — full-page redirect to `/auth/v1/authorize?provider=google` with `redirect_to` = the admin page URL (add it to Supabase → Auth → Redirect URLs).
  * `SMCL.handleAuth()` — parses the OAuth fragment on return, stores the session, wipes the URL.
  * `SMCL.whoami()` — `POST /rest/v1/rpc/admin_whoami` — **the unlock decision is made on the server**. Non-admin sessions are logged out (server-side `POST /auth/v1/logout` + local wipe) and the lock screen explains it.
  * `SMCL.restore()` — same server check for the stored session on reload; the panel re-verifies the role on EVERY load (and after every idle lock).
* Session storage moved from memory to `sessionStorage` (`smc_admin_sess`) so the panel survives reloads; token refreshes persist the rotated token.
* Sidebar name chip remains owned by the existing CMS admin-profile feature (unchanged).

## Database (`sql/step30_google_only_lockdown.sql`)

1. `google_only_signup` trigger rewritten default-deny (only `google` passes).
2. `drop function public.login_email(text,text)` + `drop table public.login_throttle`.
3. `protect_role` now allows role changes only when `auth.uid() is null` (SQL editor / service role) — signed-in clients still can never change roles. This is what makes the documented "promote an admin from the SQL editor" flow work at all (v17's trigger accidentally blocked it).
4. `admin_whoami()` security-definer RPC, granted to `authenticated` only, returns `{ok, uid, role, name, email}` with `ok = has_role(array['admin'])`.

## Verified (real tests, not eyeballing)

* **PostgreSQL (embedded, Supabase `auth` schema mock):** the full chain step1→step30 applies cleanly; 20/20 assertions pass — email/phone/anonymous sign-ups rejected with "Sign up is only available with Google", Google accepted, profile role defaults to `student`, `login_email`/`login_throttle` gone, `admin_whoami` blocked for anon/student/support and `ok:true` for admin, student self-promotion raises "role can only be changed by an admin", SQL-editor promotion works, onboarding + dashboard + curriculum gate regression-checked, step30 re-run stays idempotent.
* **JS:** all 27 inline scripts of both files parse (the only skipped fragment is the pre-existing `document.write` invoice template false-positive documented in v17.2).
* **Browser (headless, mock Supabase):** admin lock screen has zero password/e-mail inputs and one Google button; OAuth return with a student session → locked out + session wiped; with an admin session → unlocked + session stored; reload → unlocked without re-signing; lock button/idle → session destroyed. Site: login sheet shows only the Google button (also in demo mode, where it toasts instead of navigating); OAuth return with an onboarded student → straight to the dashboard; with a non-onboarded student → locked on the onboarding form (terms checkbox, read-only e-mail); logout clears the session.
* **Static audit:** zero occurrences of `grant_type=password`, `/auth/v1/signup|recover|verify|resend|otp|magiclink`, `login_email` in both HTML files.
