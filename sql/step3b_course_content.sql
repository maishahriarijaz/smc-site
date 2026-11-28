-- ============================================================
-- Shafik Math Care — Step 3b: Enrolled-course drill-down (Supabase / Postgres)
-- Run once in: Supabase Dashboard > SQL Editor  (after Steps 1, 2 and 3; before Step 4)
-- Safe to re-run.
--
-- Adds:  get_my_curriculum()  = subjects > chapters > lectures of every course the
--                               signed-in student owns, with their own done flags
--        set_lecture_done()   = save / un-save "Mark complete" for one lecture
--
-- Rules (same as the lectures RLS policy in Step 1):
--   * only courses the student is enrolled in, and only 'published' courses
--   * only 'published' lectures whose unlock_at is empty or already passed
--   * set_lecture_done refuses any lecture the student could not open
-- Video links (youtube_url) are NOT returned yet — the video player is Step 5.
-- ============================================================

create or replace function public.get_my_curriculum() returns jsonb
language sql stable security definer set search_path = public as $$
select coalesce(jsonb_object_agg(x.cid, x.subj), '{}'::jsonb)
from (
  select s.course_id as cid,
    jsonb_agg(jsonb_build_object(
      'id', s.id, 'title', s.title,
      'chapters', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'id', ch.id, 'title', ch.title,
          'lectures', (
            select coalesce(jsonb_agg(jsonb_build_object(
              'id', l.id, 'title', l.title, 'pdf_url', l.pdf_url, 'min', l.duration_min,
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

create or replace function public.set_lecture_done(p_lecture uuid, p_done boolean) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if not exists (
    select 1 from public.lectures l
      join public.chapters ch on ch.id = l.chapter_id
      join public.subjects s on s.id = ch.subject_id
      join public.enrollments e on e.course_id = s.course_id and e.user_id = auth.uid()
      join public.courses c on c.id = s.course_id and c.status = 'published'
    where l.id = p_lecture and l.status = 'published'
      and (l.unlock_at is null or l.unlock_at <= now())) then
    raise exception 'no access' using errcode = '42501';
  end if;
  insert into public.lecture_progress (user_id, lecture_id, done)
  values (auth.uid(), p_lecture, coalesce(p_done, false))
  on conflict (user_id, lecture_id) do update set done = excluded.done, updated_at = now();
  return coalesce(p_done, false);
end $$;
revoke all on function public.set_lecture_done(uuid, boolean) from public;
grant execute on function public.set_lecture_done(uuid, boolean) to authenticated;
