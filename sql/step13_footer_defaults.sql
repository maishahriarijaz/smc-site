-- Step 12 follow-up: the student site footer text now comes from pub.contact (keys footerText, copyright)
-- instead of being written into the page. Run once after step2 on a site that already has pub.contact:
-- it fills these two keys ONLY when they are missing or empty, so text you already saved is never overwritten.
-- (Re-running it after you deliberately cleared a field would put the default back; edit the text in the admin instead.)
update public.site_settings
set value = value
      || case when coalesce(value->>'footerText', '') = '' then jsonb_build_object('footerText', 'Shafik Math Care — বাংলাদেশের শিক্ষার্থীদের জন্য মানসম্মত অনলাইন ম্যাথ শিক্ষা।') else '{}'::jsonb end
      || case when coalesce(value->>'copyright', '') = '' then jsonb_build_object('copyright', '© 2026 Shafik Math Care. All copyright rights are reserved.') else '{}'::jsonb end,
    updated_at = now()
where key = 'pub.contact'
  and (coalesce(value->>'footerText', '') = '' or coalesce(value->>'copyright', '') = '');
