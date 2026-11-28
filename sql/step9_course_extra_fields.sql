-- Step 9: save the course lecture count and the teacher name text permanently.
-- Run once in the Supabase SQL Editor (safe to re-run). Run the new admin/index.html after this.
alter table public.courses
  add column if not exists lectures_count integer not null default 0 check (lectures_count >= 0),
  add column if not exists teacher_text   text    not null default '';
