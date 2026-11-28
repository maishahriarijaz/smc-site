-- ============================================================
-- Step 54: SUPABASE ADVISOR SECURITY & PERFORMANCE HARDENING
-- (safe, idempotent; run after step53 — compatible with v37/v38 frontend before or after)
-- ============================================================
-- Clears live Supabase Security & Performance Advisor findings without changing API contracts:
--  1. Locks mutable function search_path on all 8 flagged functions (lint 0011).
--  2. Revokes public/anon/authenticated EXECUTE on internal helper gw_origin_allowed(text) (lint 0028).
--  3. Adds missing primary key on public.audit_log_archive (lint 0004).
--  4. Adds covering indexes on all 14 unindexed foreign keys (lint 0001).
--  5. Wraps auth.uid() as (select auth.uid()) across all 14 RLS policies (lint 0003 initPlan).
--  6. Splits overlapping FOR ALL admin policies into write-only policies where *_read already
--     handles SELECT, and merges reviews UPDATE policies, eliminating all 103 duplicate
--     permissive RLS policy warnings (lint 0006).
-- ============================================================

-- ---------- 1. Lock function search_path (Security Advisor 0011) ----------
alter function public._lt_fail(text, integer, interval, interval) set search_path = public;
alter function public._lt_locked(text) set search_path = public;
alter function public.courses_touch_updated_at() set search_path = public;
alter function public.gw_origin_of(text) set search_path = public;
alter function public.gw_request_origin() set search_path = public;
alter function public.mcq_deadline(public.mcq_exams, public.mcq_attempts) set search_path = public;
alter function public.mcq_exam_status(public.mcq_exams) set search_path = public;
alter function public.mcq_score(public.mcq_exams, integer, integer) set search_path = public;

-- ---------- 2. Revoke internal helper RPC exposure (Security Advisor 0028) ----------
revoke all on function public.gw_origin_allowed(text) from public, anon, authenticated;

-- ---------- 3. Primary key on audit_log_archive (Performance Advisor 0004) ----------
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.audit_log_archive'::regclass and contype = 'p'
  ) then
    alter table public.audit_log_archive add constraint audit_log_archive_pkey primary key (id);
  end if;
end $$;

-- ---------- 4. Covering indexes on all 14 foreign keys (Performance Advisor 0001) ----------
create index if not exists announcements_batch_id_idx on public.announcements (batch_id);
create index if not exists announcements_course_id_idx on public.announcements (course_id);
create index if not exists book_orders_paid_by_idx on public.book_orders (paid_by);
create index if not exists course_teachers_teacher_id_idx on public.course_teachers (teacher_id);
create index if not exists courses_batch_id_idx on public.courses (batch_id);
create index if not exists dashboard_banners_batch_id_idx on public.dashboard_banners (batch_id);
create index if not exists enrollments_granted_by_idx on public.enrollments (granted_by);
create index if not exists exam_results_exam_id_idx on public.exam_results (exam_id);
create index if not exists exams_course_id_idx on public.exams (course_id);
create index if not exists gw_payments_submitted_by_idx on public.gw_payments (submitted_by);
create index if not exists gw_payments_verified_by_idx on public.gw_payments (verified_by);
create index if not exists orders_paid_by_idx on public.orders (paid_by);
create index if not exists reviews_user_id_idx on public.reviews (user_id);
create index if not exists routine_items_course_id_idx on public.routine_items (course_id);

-- ---------- 5 & 6. RLS initPlan (select auth.uid()) + single permissive policy per action ----------

-- profiles
drop policy if exists p_self_read on public.profiles;
create policy p_self_read on public.profiles for select
  using ((id = (select auth.uid())) or public.is_admin());

drop policy if exists p_self_update on public.profiles;
create policy p_self_update on public.profiles for update
  using ((id = (select auth.uid())) or public.is_admin())
  with check ((id = (select auth.uid())) or public.is_admin());

-- mcq_attempts
drop policy if exists att_own on public.mcq_attempts;
create policy att_own on public.mcq_attempts for select
  using ((user_id = (select auth.uid())) or public.has_role(array['admin'::text, 'support'::text]));

-- lecture_progress (replaces overlapping prog_admin_read + prog_own)
drop policy if exists prog_admin_read on public.lecture_progress;
drop policy if exists prog_own on public.lecture_progress;
drop policy if exists prog_select on public.lecture_progress;
drop policy if exists prog_ins on public.lecture_progress;
drop policy if exists prog_upd on public.lecture_progress;
drop policy if exists prog_del on public.lecture_progress;
create policy prog_select on public.lecture_progress for select
  using ((user_id = (select auth.uid())) or public.is_admin());
create policy prog_ins on public.lecture_progress for insert
  with check (user_id = (select auth.uid()));
create policy prog_upd on public.lecture_progress for update
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy prog_del on public.lecture_progress for delete
  using (user_id = (select auth.uid()));

-- reviews (replaces overlapping rev_admin + rev_own_update on UPDATE)
drop policy if exists rev_read on public.reviews;
create policy rev_read on public.reviews for select
  using ((status = 'approved'::text) or (user_id = (select auth.uid())) or public.is_admin());

drop policy if exists rev_insert on public.reviews;
create policy rev_insert on public.reviews for insert
  with check ((user_id = (select auth.uid())) and (status = 'pending'::text) and public.has_course_access(course_id));

drop policy if exists rev_admin on public.reviews;
drop policy if exists rev_own_update on public.reviews;
drop policy if exists rev_update on public.reviews;
create policy rev_update on public.reviews for update
  using (public.is_admin() or (user_id = (select auth.uid())))
  with check (public.is_admin() or ((user_id = (select auth.uid())) and (status = 'pending'::text) and public.has_course_access(course_id)));

-- Helper macro via DO block to split 18 is_admin() FOR ALL policies into write-only policies
do $$
declare
  t record;
begin
  for t in
    select * from (values
      ('announcements',    'ann_admin'),
      ('batches',          'batches_admin'),
      ('books',            'books_admin'),
      ('chapters',         'chapters_admin'),
      ('course_teachers',  'course_teachers_admin'),
      ('courses',          'courses_admin'),
      ('dashboard_banners','banners_admin'),
      ('enrollments',      'enr_admin'),
      ('exam_results',     'results_admin'),
      ('exams',            'exam_admin'),
      ('lectures',         'lectures_admin'),
      ('marathons',        'marathons_admin'),
      ('orders',           'ord_admin'),
      ('routine_items',    'routine_items_admin'),
      ('site_settings',    'site_settings_admin'),
      ('subjects',         'subjects_admin'),
      ('teachers',         'teachers_admin'),
      ('testimonials',     'testimonials_admin')
    ) as v(tbl, pol)
  loop
    execute format('drop policy if exists %I on public.%I', t.pol, t.tbl);
    execute format('drop policy if exists %I on public.%I', t.pol || '_ins', t.tbl);
    execute format('drop policy if exists %I on public.%I', t.pol || '_upd', t.tbl);
    execute format('drop policy if exists %I on public.%I', t.pol || '_del', t.tbl);
    execute format('create policy %I on public.%I for insert with check (public.is_admin())', t.pol || '_ins', t.tbl);
    execute format('create policy %I on public.%I for update using (public.is_admin()) with check (public.is_admin())', t.pol || '_upd', t.tbl);
    execute format('create policy %I on public.%I for delete using (public.is_admin())', t.pol || '_del', t.tbl);
  end loop;
end $$;

-- Update SELECT policies on those tables to use (select auth.uid()) and guarantee is_admin() read access
drop policy if exists ann_read on public.announcements;
create policy ann_read on public.announcements for select
  using (
    public.is_admin()
    or (
      ((select auth.uid()) is not null)
      and (publish_at <= now())
      and (
        ((course_id is null) and (batch_id is null))
        or ((course_id is not null) and public.has_course_access(course_id))
        or ((batch_id is not null) and (batch_id = any (public.my_batch_ids())))
      )
    )
  );

drop policy if exists chapters_read on public.chapters;
create policy chapters_read on public.chapters for select
  using (
    public.is_admin()
    or exists (
      select 1 from public.subjects s
      where s.id = chapters.subject_id and public.has_course_access(s.course_id)
    )
  );

drop policy if exists subjects_read on public.subjects;
create policy subjects_read on public.subjects for select
  using (public.is_admin() or public.has_course_access(course_id));

drop policy if exists banners_read on public.dashboard_banners;
create policy banners_read on public.dashboard_banners for select
  using (
    public.is_admin()
    or (((select auth.uid()) is not null) and active and ((batch_id is null) or (batch_id = any (public.my_batch_ids()))))
  );

drop policy if exists enr_read on public.enrollments;
create policy enr_read on public.enrollments for select
  using ((user_id = (select auth.uid())) or public.is_admin());

drop policy if exists results_read on public.exam_results;
create policy results_read on public.exam_results for select
  using ((user_id = (select auth.uid())) or public.is_admin());

drop policy if exists ord_read on public.orders;
create policy ord_read on public.orders for select
  using ((user_id = (select auth.uid())) or public.is_admin());

drop policy if exists routine_items_read on public.routine_items;
create policy routine_items_read on public.routine_items for select
  using (
    public.is_admin()
    or (((select auth.uid()) is not null) and ((course_id is null) or public.has_course_access(course_id)))
  );

-- MCQ tables: split FOR ALL admin policies into write-only policies & optimize exams_read initPlan
do $$
declare
  t record;
begin
  for t in
    select * from (values
      ('mcq_classes',  'mcq_classes_admin'),
      ('mcq_exams',    'exams_admin'),
      ('mcq_subjects', 'mcq_subj_admin')
    ) as v(tbl, pol)
  loop
    execute format('drop policy if exists %I on public.%I', t.pol, t.tbl);
    execute format('drop policy if exists %I on public.%I', t.pol || '_ins', t.tbl);
    execute format('drop policy if exists %I on public.%I', t.pol || '_upd', t.tbl);
    execute format('drop policy if exists %I on public.%I', t.pol || '_del', t.tbl);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.has_role(array[''admin''::text, ''editor''::text]))', t.pol || '_ins', t.tbl);
    execute format('create policy %I on public.%I for update to authenticated using (public.has_role(array[''admin''::text, ''editor''::text])) with check (public.has_role(array[''admin''::text, ''editor''::text]))', t.pol || '_upd', t.tbl);
    execute format('create policy %I on public.%I for delete to authenticated using (public.has_role(array[''admin''::text, ''editor''::text]))', t.pol || '_del', t.tbl);
  end loop;
end $$;

drop policy if exists exams_read on public.mcq_exams;
create policy exams_read on public.mcq_exams for select to authenticated
  using (
    public.has_role(array['admin'::text, 'editor'::text, 'support'::text])
    or (
      published
      and (starts_at is not null)
      and (ends_at is not null)
      and (
        (
          (audience = 'course'::text)
          and (course_id is not null)
          and exists (
            select 1 from public.enrollments en
            where en.user_id = (select auth.uid()) and en.course_id = mcq_exams.course_id
          )
        )
        or (
          (audience = 'public'::text)
          and (
            nullif(btrim(coalesce(class_name, ''::text)), ''::text) is null
            or lower(regexp_replace(btrim(class_name), '\s+'::text, ' '::text, 'g'::text)) = coalesce((
              select lower(nullif(regexp_replace(btrim(coalesce(profiles.cls, ''::text)), '\s+'::text, ' '::text, 'g'::text), ''::text))
              from public.profiles
              where profiles.id = (select auth.uid())
            ), ''::text)
          )
        )
      )
    )
  );
