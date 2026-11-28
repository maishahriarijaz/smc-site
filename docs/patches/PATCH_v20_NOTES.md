# SMC v20 — images, banners, classes, footer

Build strings: `sites_v20-images-footer` (site) / `sites_v20-images-footer-admin` (admin).
Files changed: `smc-site/index.html`, `smc-site/admin/index.html`, new `sql/step35_course_teacher_avatar.sql`.

## Root causes found
1. **Course banners never showed on the site.** The admin saves the uploaded banner in `courses.thumbnail`
   and the database returns it, but the public site's `ban()` only drew a generated gradient. It now uses the
   uploaded image (dark overlay keeps the title readable); the theme gradient is only the fallback.
2. **Dashboard course cards** (student "my courses") ignored the same thumbnail — now shown.
3. **Admin upload lost the picture** when no ImgBB key was saved: the key dialog *replaced* the open
   course/teacher/book form, so the upload finished into a form that no longer existed. The key is now asked in a
   small overlay on top of the form; the upload resumes into the same form. Cancel restores the drop zone.
4. **Teacher photos** were missing on the course detail page (the RPC sent no avatar for course teachers).
   Run `step35_course_teacher_avatar.sql`; the photo then shows there too.
5. **Hardcoded classes still left:** book category tabs (`Class 6–8 / SSC / HSC / Admission`), sample books shown
   before data loads, and the " – SSC 2027" suffix on dashboard course titles. Tabs now = batches table + real book
   categories; the live site starts with no sample books; the suffix is gone. (Create classes in
   Admin → ওয়েবসাইট কনটেন্ট → ব্যাচ তালিকা, or the "ব্যাচ ম্যানেজ" button on the courses page.)
6. **Footer:** ~10 stacked CSS patches contradicted each other. One of them set the icon colour to dark text on
   blue/black brand backgrounds, so social icons vanished on hover. Replaced by one final block: clean 3-column
   layout, round social icons that fill with the brand colour (white icon, lift + pop, no tooltip clipping),
   quick-link underline slide, contact-row icon animation, app-badge lift, keyboard focus rings,
   reduced-motion support.

## Deploy
Upload both HTML files, run `sql/step35_course_teacher_avatar.sql` once (safe to re-run), hard-refresh.
Verify `SMC_BUILD` in the console. Footer social icons appear only for links filled in Admin → Website Settings.

## Test checklist
* Admin → course → upload banner (no ImgBB key yet): key overlay appears over the form, form data stays, image lands in the preview; save; site card/detail show it.
* Same for a teacher photo → home teachers strip, About page and course detail.
* Add a batch "Class 9 2027" → appears in book tabs, chips, dropdowns.
* Hover each footer icon (Facebook/YouTube/Instagram/TikTok): brand fill, white icon.
* Not verified in a real browser in this environment (static check + JS syntax check only) — please smoke-test on your deploy.

## Addendum — enrolled course screens (subjects / chapters / lectures)
* Course header banner inside an enrolled course now uses the uploaded course banner (it only showed a gradient).
* Subject, chapter and lecture cards now draw the admin-uploaded banner as a real `<img>` layer (cover, dark overlay,
  title on top); a broken link removes itself and the gradient shows. Works for the course list card too.
* If a subject still shows no picture after deploy, check in Admin → course → subject that the banner preview shows,
  and that the subject was saved (the ImgBB key prompt used to wipe the form — fixed above).
