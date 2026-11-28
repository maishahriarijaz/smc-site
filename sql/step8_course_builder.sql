-- ============================================================
-- Shafik Math Care — Step 8: Course builder (banners + video links) (Supabase / Postgres)
-- Run once in: Supabase Dashboard > SQL Editor  (after Steps 1, 2, 3 and 3b)
-- Safe to re-run.
--
-- Adds:  banner_url on subjects, chapters and lectures
--        https-only check on youtube_url / pdf_url / banner_url (no "javascript:" links)
--        get_my_curriculum() now also returns, per lecture, the video link ('video'),
--        notes text ('notes') and banner ('banner'); per subject / chapter: 'banner'
--
-- Who gets the video link (unchanged rules from Step 3b):
--   * only a signed-in student who owns the course, and only while the course is 'published'
--   * only 'published' lectures whose unlock_at is empty or already passed
--   * draft or still-locked lectures return nothing at all, not even their title
-- The admin (profiles.role = 'admin') creates / edits / deletes subjects, chapters and
-- lectures straight through the existing *_admin RLS policies from Step 1. No new policy needed.
-- ============================================================

alter table public.subjects add column if not exists banner_url text;
alter table public.chapters add column if not exists banner_url text;
alter table public.lectures add column if not exists banner_url text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'subjects_banner_https') then
    alter table public.subjects add constraint subjects_banner_https
      check (banner_url is null or banner_url ~* '^https?://') not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'chapters_banner_https') then
    alter table public.chapters add constraint chapters_banner_https
      check (banner_url is null or banner_url ~* '^https?://') not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'lectures_urls_https') then
    alter table public.lectures add constraint lectures_urls_https
      check ((youtube_url is null or youtube_url ~* '^https?://')
         and (pdf_url is null or pdf_url ~* '^https?://')
         and (banner_url is null or banner_url ~* '^https?://')) not valid;
  end if;
end $$;

create or replace function public.get_my_curriculum() returns jsonb
language sql stable security definer set search_path = public as $$
select coalesce(jsonb_object_agg(x.cid, x.subj), '{}'::jsonb)
from (
  select s.course_id as cid,
    jsonb_agg(jsonb_build_object(
      'id', s.id, 'title', s.title, 'banner', s.banner_url,
      'chapters', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'id', ch.id, 'title', ch.title, 'banner', ch.banner_url,
          'lectures', (
            select coalesce(jsonb_agg(jsonb_build_object(
              'id', l.id, 'title', l.title, 'banner', l.banner_url,
              'video', l.youtube_url, 'pdf_url', l.pdf_url, 'notes', l.notes, 'min', l.duration_min,
              'done', coalesce(lp.done, false)) order by l.sort, l.title), '[]'::jsonb)
            from public.lectures l
            left join public.lecture_progress lp on lp.lecture_id = l.id and lp.user_id = auth.uid()
            where l.chapter_id = ch.id and l.status = 'published'
              and (l.unlock_at is null or l.unlock_at <= now()))
        ) order by ch.sort, ch.title), '[]'::jsonb)
        from public.chapters ch where ch.subject_id = s.id)
    ) order by s.sort, s.title) as subj
  from public.subjects s
  where auth.uid() is not null
    and s.course_id in (select e.course_id from public.enrollments e
                        join public.courses c on c.id = e.course_id
                        where e.user_id = auth.uid() and c.status = 'published')
  group by s.course_id
) x;
$$;
revoke all on function public.get_my_curriculum() from public;
grant execute on function public.get_my_curriculum() to authenticated;
