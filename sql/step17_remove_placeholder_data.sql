-- Step 17: clean up demo/placeholder values on a database that ALREADY loaded the old step2 seed.
-- Run once, only if that happened. Safe to re-run. A fresh install never needs it (step2 no longer seeds them).
-- Every statement matches the exact placeholder value, so anything you edited yourself is left alone.

-- 1) placeholder contact details
update public.site_settings
set value = value
      || case when value->>'phone'    = '017XXXXXXXXX'   then '{"phone": ""}'::jsonb    else '{}'::jsonb end
      || case when value->>'whatsapp' = '8801700000000'  then '{"whatsapp": ""}'::jsonb else '{}'::jsonb end,
    updated_at = now()
where key = 'pub.contact'
  and (value->>'phone' = '017XXXXXXXXX' or value->>'whatsapp' = '8801700000000');

-- 2) invented hero statistics (4.9 rating / 342 enrolled)
update public.site_settings
set value = value || '{"stats": []}'::jsonb, updated_at = now()
where key = 'pub.home'
  and value->'stats' = '[{"v": "৪.৯", "l": "রেটিং"}, {"v": "৩৪২", "l": "জন ভর্তি"}, {"v": "৩ মাস", "l": "পূর্ণ কোর্স"}]'::jsonb;

-- 3) demo courses: take them off the public site, drop the example.com buy link
update public.courses set status = 'draft'
where buy_url like 'https://example.com/%' and status = 'published';
update public.courses set buy_url = null where buy_url like 'https://example.com/%';

-- 4) invented enrolment / rating / review counts on the three demo courses
update public.courses
set enrolled_offset = 0, rating_seed = null, reviews_seed = 0
where (id, enrolled_offset) in (('math-master', 342), ('geometry-crash', 233), ('hsc-higher-math-1', 238));

-- 5) coupon promo that points to a coupon which does not exist
update public.site_settings
set value = value || '{"coupon": ""}'::jsonb, updated_at = now()
where key = 'pub.dashboard'
  and value->>'coupon' like '%MATH10%'
  and not exists (select 1 from public.coupons where code = 'MATH10' and active);

-- Not touched on purpose (they are content, not placeholders; review them in the admin):
-- demo teachers, books, testimonials, marathons and the weekly routine from the old seed.
