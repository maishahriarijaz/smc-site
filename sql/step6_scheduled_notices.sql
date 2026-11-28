-- ============================================================
-- Shafik Math Care — Step 6: Scheduled notices (Supabase / Postgres)
-- Run once in: Supabase Dashboard > SQL Editor  (after Steps 1-3)
-- Safe to re-run.
--
-- Adds:  announcements.publish_at  (when the notice becomes visible to students)
-- Changes: students only see a notice once publish_at has passed
--          (policy ann_read and get_my_dashboard()). Admins always see all.
-- Existing notices keep their original date (publish_at = created_at).
-- Students get a scheduled notice the next time they open or refresh the dashboard.
-- ============================================================

-- ---------- 1. column ----------
alter table public.announcements add column if not exists publish_at timestamptz;
update public.announcements set publish_at = created_at where publish_at is null;
alter table public.announcements alter column publish_at set default now();
alter table public.announcements alter column publish_at set not null;
create index if not exists announcements_publish_at_idx on public.announcements (publish_at desc);

-- ---------- 2. policy: hide notices that are not due yet ----------
drop policy if exists ann_read on public.announcements;
create policy ann_read on public.announcements for select using (
  public.is_admin() or (auth.uid() is not null and publish_at <= now() and (
    (course_id is null and batch_id is null)
    or (course_id is not null and public.has_course_access(course_id))
    or (batch_id is not null and batch_id = any (public.my_batch_ids())))));

-- ---------- 3. dashboard call: same as Step 3, notices filtered by publish_at ----------
create or replace function public.get_my_dashboard() returns jsonb
language sql stable security definer set search_path = public as $$
with me as (select * from public.profiles where id = auth.uid()),
own as (select c.* from public.enrollments e join public.courses c on c.id = e.course_id
        where e.user_id = auth.uid() and c.status = 'published')
select jsonb_build_object(
  'profile', (select jsonb_build_object('id', id, 'name', name, 'phone', phone, 'email', email, 'cls', cls,
                'school', school, 'division', division, 'dist', dist, 'streak', streak, 'notif', notif,
                'role', role, 'created_at', created_at) from me),
  'courses', coalesce((select jsonb_agg(jsonb_build_object(
      'id', o.id, 'title', o.title, 'short_title', coalesce(o.short_title, o.title), 'theme', o.theme,
      'thumbnail', o.thumbnail, 'batch', (select name from public.batches where id = o.batch_id),
      'total', (select count(*) from public.lectures l join public.chapters ch on ch.id = l.chapter_id
                join public.subjects s on s.id = ch.subject_id where s.course_id = o.id and l.status = 'published'),
      'done',  (select count(*) from public.lecture_progress lp join public.lectures l on l.id = lp.lecture_id
                join public.chapters ch on ch.id = l.chapter_id join public.subjects s on s.id = ch.subject_id
                where s.course_id = o.id and lp.user_id = auth.uid() and lp.done and l.status = 'published'),
      'mentors', (select coalesce(jsonb_agg(t.name order by t.sort, t.name), '[]'::jsonb)
                  from public.course_teachers ct join public.teachers t on t.id = ct.teacher_id
                  where ct.course_id = o.id and t.active),
      'my_review', (select jsonb_build_object('rating', r.rating, 'body', r.body, 'status', r.status)
                    from public.reviews r where r.course_id = o.id and r.user_id = auth.uid())
    ) order by o.sort) from own o), '[]'::jsonb),
  'routine', coalesce((select jsonb_agg(jsonb_build_object('day', r.day_idx, 'time', r.time_label,
      'subject', r.subject, 'kind', r.kind, 'teacher', r.teacher, 'live_url', r.live_url, 'course_id', r.course_id)
      order by r.day_idx, r.sort)
    from public.routine_items r where r.course_id is null or r.course_id in (select id from own)), '[]'::jsonb),
  'banners', coalesce((select jsonb_agg(jsonb_build_object('title', b.title, 'body', b.body,
      'link_label', b.link_label, 'link_url', b.link_url) order by b.sort, b.created_at)
    from public.dashboard_banners b
    where b.active and (b.batch_id is null or b.batch_id = any (public.my_batch_ids()))), '[]'::jsonb),
  'announcements', coalesce((select jsonb_agg(x) from (
      select jsonb_build_object('id', a.id, 'text', a.text, 'course_id', a.course_id, 'pinned', a.pinned,
             'created_at', a.publish_at) as x
      from public.announcements a
      where a.publish_at <= now()
        and ((a.course_id is null and a.batch_id is null)
         or (a.course_id is not null and a.course_id in (select id from own))
         or (a.batch_id is not null and a.batch_id = any (public.my_batch_ids())))
      order by a.pinned desc, a.publish_at desc limit 30) s), '[]'::jsonb),
  'exams', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'title', e.title, 'kind', e.kind,
      'course_id', e.course_id, 'questions', e.questions, 'mins', e.mins, 'marks', e.marks, 'exam_url', e.exam_url)
      order by e.title)
    from public.exams e where e.status = 'live'
      and (e.kind = 'public' or e.course_id in (select id from own))), '[]'::jsonb),
  'results', coalesce((select jsonb_agg(jsonb_build_object('title', x.title, 'score', x.score, 'total', x.total,
      'taken_at', x.taken_at) order by x.taken_at desc)
    from (select * from public.exam_results where user_id = auth.uid() order by taken_at desc limit 50) x), '[]'::jsonb),
  'orders', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'type', o.type, 'item', o.item,
      'amount', o.amount, 'method', o.method, 'status', o.status, 'created_at', o.created_at)
      order by o.created_at desc)
    from public.orders o where o.user_id = auth.uid()), '[]'::jsonb)
)
where auth.uid() is not null;
$$;
revoke all on function public.get_my_dashboard() from public;
grant execute on function public.get_my_dashboard() to authenticated;
