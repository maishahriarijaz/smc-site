# Google-only login + onboarding (v18, configured 2026-11-11) - setup & test

**Google OAuth is the ONLY way in - for students AND for the admin panel.** Every
password / e-mail-code / phone / anonymous path is removed from the code and refused
by the database. Follow the remaining steps in order.

## 0. Already wired into this package (no action needed)
Both `smc-site/index.html` and `smc-site/admin/index.html` carry the real project config in `<head>`:

```js
window.SMC_CONFIG = { url: "https://your-project.supabase.co", anonKey: "your-anon-key" };
```

* Project ref: `your-project` (URL and anon key match - verified by decoding the JWT).
* The anon/publishable key is public by design (it only identifies the project); the real
 security comes from RLS + the lockdown SQL. **Never** put the `service_role` key here.
* The Google OAuth **Web client ID** `your-google-client-id.apps.googleusercontent.com`
 is embedded in `index.html` (`GOOGLE_CLIENT_ID`) for reference / GIS fallback. The sign-in itself
 goes through the Supabase redirect, so the ID + **secret** must live in the Supabase dashboard (step 2).
* If you ever rotate the anon key: paste the new one into BOTH files (same line, `<head>`), nothing else.

## 1. Google Cloud (once - verify against what is already created)
1. Google Cloud Console → APIs & Services → OAuth consent screen: set the app name, support e-mail, and publish it (not "Testing", or only test users can sign in).
2. Credentials → OAuth client ID (**Web application**, client `your-google-client-id.apps.googleusercontent.com`).
3. **Authorized redirect URI must contain exactly:**
 `https://your-project.supabase.co/auth/v1/callback`
4. Keep the Client secret ready for the Supabase dashboard.

## 2. Supabase dashboard (once - project `your-project`)
1. Authentication → Providers → **Google**: enable, paste Client ID `your-google-client-id.apps.googleusercontent.com` + Client secret.
2. Authentication → Providers → **Email: turn it OFF.** This is what kills password
 sign-in / sign-up / password reset / e-mail OTP and magic links at the API endpoint
 itself, so a direct API call has nothing to talk to. Nothing in the app uses the
 e-mail provider any more (the admin panel signs in with Google too).
3. Authentication → Providers → **Anonymous sign-ins: turn them OFF** as well.
4. Authentication → URL Configuration:
 * **Site URL:** your live site, e.g. `https://yourdomain.com/`
 * **Redirect URLs** - add BOTH pages, exactly as served:
 * `https://yourdomain.com/` (the student site)
 * `https://yourdomain.com/admin/index.html` (the admin panel, or whatever path you host it at)
 * While testing on localhost also add the exact localhost URL(s), e.g. `http://localhost:5500/index.html`.

## 3. Database
Supabase → SQL Editor → run `sql/step29_google_only_onboarding.sql` (if v17 was not applied yet), then `sql/step30_google_only_lockdown.sql` once. Step 30 is safe to re-run and is what makes the lockdown hard:

* `google_only_signup` trigger - **only** `provider = 'google'` may create a row in `auth.users`. Email, phone, anonymous and every other provider are rejected at the database, so no password account can ever exist (that is why `grant_type=password` can never succeed - there is nothing to log in as).
* `login_email()` and `login_throttle` are dropped (legacy phone→e-mail password login).
* `protect_role` - a signed-in user can never change any role (no self-promotion); the SQL editor can promote, which is how admins are made.
* `admin_whoami()` - the server-side role check the admin panel calls right after Google sign-in.

## 4. Make yourself the admin
There are no password accounts and no trigger-disabling any more:
1. Open the site, sign in once with the Google account that should become admin (this creates the profile with role `student`).
2. Supabase → SQL Editor: `update public.profiles set role = 'admin' where email = 'that@gmail.com';`
3. Open `/admin/index.html` and sign in with the same Google account - the panel asks the server (`admin_whoami`) and unlocks only when the role is `admin`. Everyone else sees "এই Google অ্যাকাউন্টে অ্যাডমিন অনুমতি নেই".

## Site
**Already configured** - `window.SMC_CONFIG` carries the real Project URL + anon key in both
`smc-site/index.html` and `smc-site/admin/index.html`, so the package runs live as soon as
it is uploaded (no empty-config stop). `GOOGLE_CLIENT_ID` is embedded in `index.html` too.

Upload `smc-site/` (index.html, admin/index.html, assets/, and deploy the `media-sign` edge function as before).

## 5. Test checklist

### Verified while preparing this package (2026-11-11, mock-Supabase browser run + embedded PostgreSQL)
- PASS - site live mode: login sheet shows ONLY the Google button; 0 password inputs; `#au-in/#au-up/#au-fg`/tabs/demo box removed; `IS_DEMO=false`.
- PASS - Google button issues `GET /auth/v1/authorize?provider=google&prompt=select_account&redirect_to=<page URL>` (site and admin).
- PASS - OAuth return (fragment) → session stored, dashboard opens, fragment wiped.
- PASS - reload with a session → straight back to the dashboard, no re-sign-in (v18.1 restore fix).
- PASS - logout → `POST /auth/v1/logout` + local session wiped; label back to "লগইন".
- PASS - direct API from the page: `grant_type=password`, `/auth/v1/signup`, `/recover`, `/verify`, `/resend` → 403; `/rest/v1/rpc/login_email`, `/auth/v1/otp` → 404.
- PASS - demo mode (`?demo=1`/localhost): Google button explains itself with a toast, never navigates; no forms.
- PASS - admin lock screen: 0 password/e-mail inputs, exactly one Google button.
- PASS - admin OAuth return with a STUDENT session → "অ্যাডমিন অনুমতি নেই", session wiped, panel stays locked.
- PASS - admin OAuth return with an ADMIN session → panel unlocked, session in `sessionStorage`; reload → re-verified by `admin_whoami` and stays unlocked; Lock button → session destroyed.
- PASS - SQL chain step1→step30 on embedded PostgreSQL: 20/20 assertions (email/phone/anonymous sign-ups rejected, google accepted, `login_email`/`login_throttle` dropped, `admin_whoami` matrix, role-change rules, onboarding + dashboard + curriculum gate, step30 idempotent).

### To re-check on YOUR deployment after step 1–4
- [ ] Open the site → Login: only "Google দিয়ে চালিয়ে যান" is shown - no password form, no tabs, no demo-account box (also in `?demo=1` local mode; the button explains itself with a toast there).
- [ ] Brand-new Google account → lands on "প্রোফাইল সম্পূর্ণ করুন"; cannot close it; the dashboard stays unreachable (try editing the URL hash to `#dashboard`).
- [ ] Submit with a field empty → blocked; with a phone already used by someone else → "already registered".
- [ ] The onboarding form has a required terms checkbox; leaving it unticked blocks submit.
- [ ] Submit all fields → dashboard opens. Reload → straight to the dashboard (no form).
- [ ] Existing student with a complete profile → signs in with Google (same e-mail) → straight to the dashboard.
- [ ] In the browser console, `SMC_RPC("get_my_curriculum")` for a not-onboarded account is refused.
- [ ] Direct API calls are refused: `POST /auth/v1/signup` → rejected by the `google_only_signup` trigger; `POST /auth/v1/token?grant_type=password`, `/auth/v1/recover`, `/auth/v1/verify`, `/auth/v1/resend` → refused because the Email provider is off; `POST /rest/v1/rpc/login_email` → 404 (function dropped).
- [ ] Dashboard → Profile: no password-change card; e-mail is read-only and can no longer be changed at all; clearing class or division is refused.
- [ ] Admin panel: the lock screen shows ONLY "Google দিয়ে প্রবেশ করুন" (no e-mail/password fields). A non-admin Google account is refused with "এই Google অ্যাকাউন্টে অ্যাডমিন অনুমতি নেই" and its session is logged out again. An admin session survives a reload (server re-checks the role every time) and dies after the idle lock / lock button.
- [ ] Console check: `SMC_BUILD` → `sites_v18-google-only` on the site, `sites_v18-google-only-admin` on the admin.

## Notes
* Google e-mail addresses are always verified by Google - the old "verify your e-mail" code sheet is gone entirely.
* Sessions are still refreshed with the standard Supabase refresh-token grant; that is not a login method and cannot create accounts.
* If you ever need a service/staff account, give it the `support` role the same way (`update public.profiles set role='support' …`). It can work in the students/orders pages but `admin_whoami` still says no to the admin console.
* The SQL was tested end-to-end on a local PostgreSQL with the Supabase `auth` schema mock (sign-up triggers, role checks, onboarding, dashboards); run it on a staging copy as well if you can.
