# SMC v23 — UI polish + responsive (build `sites_v23-ui-polish`)

Files changed: `smc-site/index.html`, `assets/logo.png`, `assets/logo-footer.png` (dark/red wordmark; originals were white-on-transparent and unreadable on the light header/footer), new `assets/og-image.jpg` (1200x630 share card). Admin panel untouched.

## Share card
`og:image` / `twitter:image` now point to `assets/og-image.jpg` (+ type/width/height/alt).
**Before going live:** change both to an absolute URL, e.g. `https://YOUR-DOMAIN/assets/og-image.jpg` (Facebook/WhatsApp/Telegram ignore relative paths). Same for `<link rel="canonical">`.

## What changed
* Logo readable (header, drawer, dashboard, footer); old dark outline filter replaced by a faint shadow.
* Floating contact button + footer headings hide when nothing is set (`renderContact` now always runs).
* Empty hero / empty home sections (books, teachers, FAQ, why, steps) hide instead of showing a blank heading.
* Sample content is demo-only: home why/steps/teachers defaults, sample weekly routine (`PF_RT`).
* "আজকের ক্লাস" strip only when a routine exists; "কল করুন" buttons only with a phone number (and then dial it).
* About: static story/mission/stats/quote/offers hidden until set in Admin; Routine: static "ক্লাসের ধরন"/"জেনে রাখো" hidden; Books page: one honest empty message when no books.
* Footer legal links: Bengali labels, hidden until the policy text is set.
* "(ডেমো)" removed from dashboard toasts.
* Tap targets 44px (section "all" links, breadcrumbs, book-page buttons); 320px wrapping for CTAs/headings; visible focus ring.

## v23 round 2 (audit items 2–14, 16, 17)
* Dashboard support card: rows without a real phone/e-mail are removed, and the call button with them (no more "—").
* `BOOKS` sample list is now empty on the live site (demo only), like the sample routine.
* About: sample teachers + testimonials cleared on the live site at load.
* Books page: hero no longer promises "সারা দেশে হোম ডেলিভারি"; the delivery card shows the charges from Admin → Website Settings (shipInside / shipOutside) and hides until both are set (it used to state delivery times that disagreed with the checkout).
* Offline with no saved copy: the "আজকের ক্লাস" strip, empty section headings, static About/Routine texts and "০টি বই" are hidden; books show "বই লোড করা যায়নি".
* Not changed: item 1 (About content model) and 15 as requested; "শীঘ্রই …" toasts that are only reachable from the demo; checkout trust badge "সারা দেশে হোম ডেলিভারি".
