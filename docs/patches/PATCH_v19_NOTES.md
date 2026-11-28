# SMC v19 — "Classes from admin + full conditional UI" patch notes

Scope: `smc-site/index.html`, `smc-site/admin/index.html`, `sql/step34_admin_email_login.sql` (new),
`README.md`, `smc-site/CHANGELOG.md`.
Build strings: `sites_v19-classes-control` / `sites_v19-classes-control-admin` (verify in the browser console after deploy).

## Why

An external UI audit (v18 → v19) found that "class / batch" data lived in several places at once —
the `batches` table, hardcoded `<option>` lists, a hardcoded enum in the admin editor, free-text
category labels — so a course could show "SSC 2027" on its banner and "SSC 2028" on its card, and a
batch renamed in the admin panel never reached the student onboarding form. It also found footer
elements that stayed visible as dead `#top` links while nothing was configured, and the admin panel
had no e-mail + password login (v18 removed it with everything else).

One rule now applies everywhere: **anything the admin has not configured simply does not render,
and "class" has exactly one source — the `batches` table.**

## 1. Classes / batches — single source of truth

| Where | Before | After |
| --- | --- | --- |
| `window.SMC_BATCHES` (site) | 8 hardcoded SSC/HSC years | starts **empty**, filled only from `get_public_site().batches`; demo mode seeds samples |
| Onboarding "ক্লাস / ব্যাচ" dropdown | hardcoded 8 `<option>`s | filled from the batches table (`smcFillBatches()`), keeps the chosen value on refresh |
| Register form dropdown | same hardcoded list | same dynamic fill (markup now ships empty) |
| Drawer "কোর্সসমূহ" submenu | 7 hardcoded labels ("SSC 27 / 28", "HSC 2028"…) | rendered from the batches table; empty list → one "সকল কোর্স দেখুন" link |
| Home "তোমার ক্লাস ও ব্যাচ বেছে নাও" chips | filled from hardcoded array | same renderer (`smcRenderBatches()`), section hides itself when the admin empties the list |
| Admin course editor "ক্লাস গ্রুপ" | hardcoded enum `ssc/hsc/c68` | **batch dropdown fed by the batches table** (stored as `batch_id`); `cat` label + `cat_key` are derived from the chosen batch — the card can never contradict itself again |
| Admin course-list filter tabs | hardcoded SSC/HSC/Class 6–8 | built from the class groups actually present on courses |
| Admin new-course defaults | `cat: 'SSC 2027'`, `chips: ['SSC 2027', …]` | first batch from the batches table |
| Admin bundle default name | "New Master – SSC 2027" | "নতুন বান্ডেল" |
| Admin book editor category | hardcoded 4-option select | free input + datalist suggested from the batches table + existing book categories |
| Admin student editor class | free text defaulting to "SSC 2027" | free input + batch datalist (exact-match notice targeting still works) |
| Admin exam editor class_name | free text | free input + batch datalist |
| Batch manager | buried on the ওয়েবসাইট কনটেন্ট page | same editor + a **"ব্যাচ ম্যানেজ"** button on the courses page header |

Removed with it: the dead login/register/forgot form markup (`#au-in`, `#au-up`, `#au-fg`, `#au-demo`,
`#au-tabs`, `#au-or`) that v18 deleted at runtime — the HTML no longer ships any password UI at all,
every old reference is null-guarded, and in demo mode the Google button itself performs the sample login.

## 2. Footer & contact — hide what is not configured

* **Social icons**: each footer icon renders only when Admin → Website Settings has a real URL for it;
  with none, the whole "সোশ্যাল মিডিয়া" block disappears. (Before: YouTube/Instagram/TikTok sat there
  as dead `#top` links.)
* **Payment strip**: rendered by one function (`paintNote`) from two sources — gateway methods that
  really work (`gw_settings`: enabled + real number) and the manual numbers (`pub.payment`, used by
  book checkout). The hardcoded "bKash, Nagad ও Rocket পেমেন্ট শীঘ্রই আসছে" note is gone; with
  nothing configured the strip hides completely.
* **Floating contact button (FAB)**: hidden when none of WhatsApp / Telegram / Facebook is configured.
* **About page quote**: the sample quote no longer shows when the admin has not set one.
* Already conditional from earlier versions (unchanged): app-store badges, WhatsApp/Telegram/Facebook
  links, footer address/phone/e-mail, footer text, copyright.

## 3. Admin panel — email + password login (public site stays Google-only)

* Lock screen: email + password form (sign-in), "প্রথমবার? সাইন আপ করুন" toggle, "পাসওয়ার্ড ভুলে
  গেছেন?" reset link, and the Google button still works. Friendly Bengali errors for: wrong
  credentials, unconfirmed e-mail, disabled Email provider, allow-list rejection, rate limits.
* `SMCL.password()` (token grant), `SMCL.signup()` (`/auth/v1/signup`), `SMCL.recover()`.
* The unlock decision is unchanged: `admin_whoami` (server) must say `profiles.role = 'admin'`.
* **New SQL: `sql/step34_admin_email_login.sql`** —
  1. `public.admin_login_emails` allow-list (admin-only RLS);
  2. replaces the `google_only_signup` trigger: Google always passes, e-mail sign-ups pass ONLY for
     allow-listed addresses, everything else (phone/anonymous/…) still rejected with `42501`;
  3. an optional (commented) `handle_new_user` that auto-promotes allow-listed e-mails to admin;
  4. a step-by-step dashboard checklist (Email provider ON, Google ON, rate limits).
* Students never see a password option — the public site UI is unchanged Google-only, and the trigger
  makes non-allow-listed e-mail sign-ups impossible server-side.

## Regression checklist (v19)

1. Site console prints `sites_v19-classes-control`; admin prints `sites_v19-classes-control-admin`.
2. Footer: with only Facebook configured → one icon; no payment numbers → no strip; with bKash
   gateway enabled → bKash tile + "পেমেন্ট এখন চালু…" note.
3. Admin → ওয়েবসাইট কনটেন্ট → ব্যাচ তালিকা: add a batch (e.g. "Class 9 2027") → save → the site
   home chips, drawer submenu, onboarding dropdown and admin course editor all show it after refresh.
4. Admin → courses → নতুন কোর্স: batch dropdown lists the batches; saving without a batch is blocked
   with a toast; saved card shows the batch as the category label.
5. Onboarding a fresh Google account: the class dropdown shows exactly the batches table contents.
6. Admin lock screen: wrong password → "ইমেইল বা পাসওয়ার্ড ভুল"; sign-up of a non-allow-listed
   e-mail → allow-list message; Google sign-in still works for admins.
7. Demo mode (`?demo=1` on localhost or empty config): Google button logs into the sample dashboard;
   batch dropdowns show the 8 sample batches.
