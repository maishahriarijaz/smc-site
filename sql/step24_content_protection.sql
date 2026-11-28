-- ============================================================
-- Shafik Math Care — Step 24: course content protection (LK-01 + PF-02)
-- Run ONCE in: Supabase Dashboard > SQL Editor  (after step8; safe to re-run)
--
-- Problem (LK-01, Critical): get_my_curriculum() returned PLAIN public links
-- (unlisted YouTube, Drive /preview, direct mp4/pdf). One enrolled student could copy
-- every link and share the whole course outside the site.
--
-- What this step delivers
--   1. A PRIVATE storage bucket "course-media" (no public read; admins upload/read only).
--      Files served to students ONLY as short-lived signed URLs (60 minutes).
--   2. URL constraints now also accept "storage://course-media/<path>" values, so the
--      admin can switch a lecture from a public link to a protected storage file without
--      any other change: just upload the file to the bucket and paste the path.
--   3. get_my_curriculum(p_course) — optional course filter (PF-02: one course no longer
--      loads every enrolled course's full curriculum) and storage:// values are NOT sent
--      as plain links: they come back as media_path / pdf_path fields instead.
--      Plain https links keep working exactly as before (legacy media).
--   4. The student page (index.html) exchanges media_path values for signed URLs through
--      the included Edge Function (see edge-functions/media-sign/index.ts in the zip).
--      Deploy once with:  supabase functions deploy media-sign
--
-- Enforced by the Edge Function: a signed URL is issued ONLY when the caller holds a
-- valid Supabase session AND is enrolled in the course that owns the file
-- (bucket path convention: course-media/<course_id>/<file>).
-- ============================================================

-- ---------- 1) private bucket ----------
insert into storage.buckets (id, name, public)
values ('course-media', 'course-media', false)
on conflict (id) do update set public = false;

-- admins manage the files; everyone else gets NOTHING directly (signed URLs only)
drop policy if exists course_media_admin_all on storage.objects;
create policy course_media_admin_all on storage.objects
  for all to authenticated
  using (bucket_id = 'course-media' and public.is_admin())
  with check (bucket_id = 'course-media' and public.is_admin());

-- ---------- 2) constraints: allow storage://course-media/ paths next to https URLs ----------
do $$
begin
  if exists (select 1 from pg_constraint where conname = 'subjects_banner_https') then
    alter table public.subjects drop constraint subjects_banner_https;
  end if;
  if exists (select 1 from pg_constraint where conname = 'chapters_banner_https') then
    alter table public.chapters drop constraint chapters_banner_https;
  end if;
  if exists (select 1 from pg_constraint where conname = 'lectures_urls_https') then
    alter table public.lectures drop constraint lectures_urls_https;
  end if;
end $$;

alter table public.subjects add constraint subjects_banner_https
  check (banner_url is null or banner_url ~* '^(https?://|storage://course-media/)') not valid;
alter table public.chapters add constraint chapters_banner_https
  check (banner_url is null or banner_url ~* '^(https?://|storage://course-media/)') not valid;
alter table public.lectures add constraint lectures_urls_https
  check ((youtube_url is null or youtube_url ~* '^(https?://|storage://course-media/)')
     and (pdf_url is null or pdf_url ~* '^(https?://|storage://course-media/)')
     and (banner_url is null or banner_url ~* '^(https?://|storage://course-media/)')) not valid;

-- ---------- 3) parameterized curriculum (LK-01 media paths + PF-02 course filter) ----------
-- replaces the 0-argument version from step8
drop function if exists public.get_my_curriculum();
create or replace function public.get_my_curriculum(p_course text default null) returns jsonb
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
              'video',      case when l.youtube_url like 'storage://course-media/%' then null else l.youtube_url end,
              'vid_path',   case when l.youtube_url like 'storage://course-media/%' then l.youtube_url else null end,
              'pdf_url',    case when l.pdf_url    like 'storage://course-media/%' then null else l.pdf_url end,
              'pdf_path',   case when l.pdf_url    like 'storage://course-media/%' then l.pdf_url else null end,
              'notes', l.notes, 'min', l.duration_min,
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
                        where e.user_id = auth.uid() and c.status = 'published'
                          and (p_course is null or e.course_id = p_course))
  group by s.course_id
) x;
$$;
revoke all on function public.get_my_curriculum(text) from public;
grant execute on function public.get_my_curriculum(text) to authenticated;
