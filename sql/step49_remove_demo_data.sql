-- ============================================================
-- Step 49: remove the old DEMO / SAMPLE rows from a LIVE database (safe, idempotent)
-- Run once after step48. A fresh install needs nothing from this file.
-- ============================================================
-- Since v36 the site and both admin panels have no demo mode and no built-in sample data: every
-- section is filled from the server, and a section the server has nothing for is simply empty.
-- This file removes what the old demo seed (step2b, now deleted from the repo) left in a database.
--
-- It is deliberately careful. Every statement matches the EXACT seeded values AND is skipped for a row
-- that real data depends on. So nothing you edited, published, sold, enrolled students in, or built
-- lessons under is touched:
--   * a course is removed only if it is still a draft with its seed title, has no enrolments, no
--     orders and no lectures;
--   * a book only if it is still hidden with its seed title and appears in no book order;
--   * teachers / marathons / testimonials only if they are still inactive with their seed text;
--   * the MATH10 coupon only if it was never used.
-- Anything that fails a check stays - review it in the admin panel.
-- Reports at the end (select statements) show what is left.
-- ============================================================

begin;

-- 1) About page: the invented student quote ("নুসরাত, SSC")
update public.site_settings
set value = value - 'quote', updated_at = now()
where key = 'pub.about'
  and value->'quote' = '{"text": "ম্যাথকে ভয় পেতাম, এখন সবচেয়ে প্রিয় বিষয়।", "cite": "নুসরাত, SSC"}'::jsonb;

-- 2) sample courses (their subjects / chapters / teacher links / routine rows go with them)
delete from public.courses c
where (c.id, c.title) in (
        ('math-master',       'Math Master – SSC 2027 Full Course'),
        ('geometry-crash',    'Geometry Crash Course – SSC 2027'),
        ('hsc-higher-math-1', 'HSC Higher Math 1st Paper – 2027'))
  and c.status = 'draft'
  and not exists (select 1 from public.enrollments e where e.course_id = c.id)
  and not exists (select 1 from public.orders o where o.course_id = c.id)
  and not exists (select 1 from public.subjects s
                  join public.chapters ch on ch.subject_id = s.id
                  join public.lectures l on l.chapter_id = ch.id
                  where s.course_id = c.id);

-- 3) sample teachers (only when no remaining course uses them)
delete from public.teachers t
where (t.id::text, t.name, t.bio) in (
        ('00000000-0000-4000-8000-000000000001', 'Shafik Sir',   'গণিতকে সহজ ও আনন্দের করে তোলাই তাঁর লক্ষ্য।'),
        ('00000000-0000-4000-8000-000000000002', 'Arif Sir',     'কঠিন টপিকও ধাপে ধাপে বুঝিয়ে দেন।'),
        ('00000000-0000-4000-8000-000000000003', 'Nasrin Madam', 'ভিত্তি মজবুত করতে বেসিক থেকে শেখান।'),
        ('00000000-0000-4000-8000-000000000004', 'Rakib Sir',    'ভর্তি পরীক্ষার কৌশল ও দ্রুত সমাধানে দক্ষ।'))
  and not t.active
  and not exists (select 1 from public.course_teachers ct where ct.teacher_id = t.id);

-- 4) sample books (hidden, never ordered)
delete from public.books b
where (b.id, b.title) in (
        ('ssc-math', 'SSC Math'), ('hsc-hm1', 'HSC Higher Math'), ('class8-math', 'Class 8 Math'),
        ('class6-math', 'Class 6 Math'), ('ssc-geo', 'SSC Geometry'), ('hsc-hm2', 'HSC Higher Math'),
        ('admission', 'Admission Math'), ('ssc-model', 'SSC Model Test'))
  and b.status = 'hidden'
  and not exists (select 1 from public.book_orders bo where position('"' || b.id || '"' in bo.items::text) > 0);

-- 5) sample weekly routine (the six rows with no course and no live link)
delete from public.routine_items r
where r.course_id is null and r.live_url is null
  and (r.day_idx, r.time_label, r.subject, r.kind, r.teacher) in (
        (6, 'রাত ৮টা', 'Algebra',          'লাইভ ক্লাস', 'Shafik Sir'),
        (0, 'রাত ৮টা', 'Geometry',         'লাইভ ক্লাস', 'Arif Sir'),
        (1, 'রাত ৮টা', 'Higher Math',      'লাইভ ক্লাস', 'Arif Sir'),
        (2, 'রাত ৯টা', 'প্র্যাকটিস ক্লাস', 'প্র্যাকটিস',  'Shafik Sir'),
        (3, 'রাত ৮টা', 'Q & A সেশন',        'Q & A',       'Shafik Math Care টিম'),
        (4, 'রাত ৮টা', 'উইকলি এক্সাম',      'এক্সাম',      'Online Exam Portal'));

-- 6) sample marathons and testimonials (still inactive)
delete from public.marathons m
where not m.active
  and (m.title, m.descr) in (
        ('Algebra', '৩ ঘণ্টার ম্যারাথন'), ('Geometry', '৩ ঘণ্টার ম্যারাথন'),
        ('Higher Math', '৩ ঘণ্টার ম্যারাথন'), ('মেগা রিভিশন', 'পরীক্ষার আগের সপ্তাহে'));

delete from public.testimonials t
where not t.active
  and (t.name, t.badge, t.quote) in (
        ('নুসরাত', 'SSC',     'ম্যাথকে ভয় পেতাম, এখন সবচেয়ে প্রিয় বিষয়।'),
        ('তানভীর', 'HSC',     'ডাউট দ্রুত সমাধান হয়, ধাপে ধাপে বোঝানো হয়।'),
        ('মীম',    'Class 8', 'উইকলি পরীক্ষায় দুর্বলতা ধরা পড়ে।'));

-- 7) the sample MATH10 coupon (and its promo text on the student dashboard) - only if it was never used
delete from public.coupons cp
where cp.code = 'MATH10' and cp.percent = 10 and cp.per_user = 1 and cp.used = 0
  and not exists (select 1 from public.coupon_uses u where u.code = cp.code);

update public.site_settings
set value = value || '{"coupon": ""}'::jsonb, updated_at = now()
where key = 'pub.dashboard'
  and value->>'coupon' like '%MATH10%'
  and not exists (select 1 from public.coupons where code = 'MATH10');

-- 8) the payment page has no sample mode any more: make sure the old test-mode flag is off
update public.gw_settings set demo = false where demo is distinct from false;

commit;

-- ---- what is left (review in the admin panel) ----
-- select id, title, status from public.courses order by sort;
-- select name, active from public.teachers order by sort;
-- select id, title, status from public.books order by sort;
-- select code, used, active from public.coupons;
