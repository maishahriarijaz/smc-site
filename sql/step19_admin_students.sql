-- Step 19: the admin student screen reads and writes the real database (audit #5).
-- Run once after step7 (needs has_role) and step1 (profiles, enrollments). Safe to re-run.
--
-- Before this the live admin showed a student list kept in the browser (demo data). Now:
--   admin_list_students()                  -> every student with enrolled courses, progress and e-mail status
--   admin_verify_student(p_user)           -> marks the e-mail as confirmed (auth.users.email_confirmed_at)
--   admin_delete_student(p_user)           -> removes the account (auth.users; profile, enrolments, progress cascade)
-- Profile fields (name, phone, class, school, district, photo) are edited with a plain PATCH on public.profiles
-- (admin RLS from step1). Course access is edited on public.enrollments (admin RLS from step1).
-- Every function returns {"ok": true|false, "msg": "..."} and checks the caller's role itself.

create or replace function public.admin_list_students() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_role(array['admin','support']) then
    return jsonb_build_object('ok', false, 'msg', 'অনুমতি নেই'); end if;
  return jsonb_build_object('ok', true, 'students', coalesce((
    select jsonb_agg(x order by x.created_at desc) from (
      select p.id, p.name, p.phone, p.email, p.cls, p.school, p.division, p.dist,
             p.avatar_url, p.streak, p.created_at,
             (u.email_confirmed_at is not null) as verified,
             coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title) order by c.title)
                       from public.enrollments e join public.courses c on c.id = e.course_id
                       where e.user_id = p.id), '[]'::jsonb) as courses,
             -- progress = published lectures marked done / published lectures, over the courses the student owns
             (select count(*) from public.enrollments e
                join public.subjects s on s.course_id = e.course_id
                join public.chapters ch on ch.subject_id = s.id
                join public.lectures l on l.chapter_id = ch.id and l.status = 'published'
              where e.user_id = p.id) as lec_total,
             (select count(*) from public.enrollments e
                join public.subjects s on s.course_id = e.course_id
                join public.chapters ch on ch.subject_id = s.id
                join public.lectures l on l.chapter_id = ch.id and l.status = 'published'
                join public.lecture_progress lp on lp.lecture_id = l.id and lp.user_id = p.id and lp.done
              where e.user_id = p.id) as lec_done
      from public.profiles p
      left join auth.users u on u.id = p.id
      where p.role = 'student'
    ) x), '[]'::jsonb));
end $$;

create or replace function public.admin_verify_student(p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role(array['admin','support']) then
    return jsonb_build_object('ok', false, 'msg', 'অনুমতি নেই'); end if;
  if not exists (select 1 from public.profiles where id = p_user and role = 'student') then
    return jsonb_build_object('ok', false, 'msg', 'শিক্ষার্থী পাওয়া যায়নি'); end if;
  update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()) where id = p_user;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.admin_delete_student(p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role(array['admin']) then
    return jsonb_build_object('ok', false, 'msg', 'শুধু অ্যাডমিন শিক্ষার্থী মুছতে পারে'); end if;
  if p_user = auth.uid() then
    return jsonb_build_object('ok', false, 'msg', 'নিজের অ্যাকাউন্ট মুছা যায় না'); end if;
  if not exists (select 1 from public.profiles where id = p_user and role = 'student') then
    return jsonb_build_object('ok', false, 'msg', 'শিক্ষার্থী পাওয়া যায়নি (অ্যাডমিন/স্টাফ অ্যাকাউন্ট এখান থেকে মুছা যায় না)'); end if;
  delete from auth.users where id = p_user;   -- cascades to profiles, enrollments, lecture_progress, exam_results ...
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.admin_list_students(), public.admin_verify_student(uuid), public.admin_delete_student(uuid) from public, anon;
grant execute on function public.admin_list_students(), public.admin_verify_student(uuid), public.admin_delete_student(uuid) to authenticated;

-- Check (anon_can must be false):
--   select has_function_privilege('anon', 'public.admin_list_students()', 'execute') as anon_can;
