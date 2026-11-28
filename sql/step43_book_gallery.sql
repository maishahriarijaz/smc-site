-- step43_book_gallery.sql  (idempotent; apply BEFORE uploading the new admin/index.html + index.html)
-- Books can now carry several pictures: books.cover is the front cover, books.gallery holds the extra ones
-- (back cover, inside pages ...). get_public_site() is step40's version with ONE change: each book also returns 'gallery'.
-- No other table, policy or grant changes. Rolling back = re-run step40's get_public_site(); the column can stay.

alter table public.books add column if not exists gallery text[] not null default '{}';

create or replace function public.get_public_site() returns jsonb
language sql stable security definer set search_path = public as $$
select jsonb_build_object(
  'settings', coalesce((select jsonb_object_agg(substr(key, 5), value)
                        from public.site_settings where key like 'pub.%'), '{}'::jsonb),
  'batches',  coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name) order by sort, name)
                        from public.batches where active), '[]'::jsonb),
  'teachers', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'role', role,
                          'bio', bio, 'avatar', avatar_url, 'color', color) order by sort, name)
                        from public.teachers where active), '[]'::jsonb),
  'courses',  coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.id, 'title', c.title, 'short_title', c.short_title, 'cat', c.cat, 'cat_key', c.cat_key,
      'h1', c.banner_h1, 'h2', c.banner_h2, 'chips', c.chips, 'batch', b.name,
      'price', c.price, 'old_price', c.old_price, 'duration', c.duration, 'buy_url', c.buy_url,
      'theme', c.theme, 'thumbnail', c.thumbnail,
      'includes', c.includes, 'who', c.who, 'about', c.about, 'faq', c.faq, 'bundles', c.bundles,
      'enrolled', c.enrolled_offset + en.n,
      'review_count', rv.n + c.reviews_seed,
      'rating', case when rv.n + c.reviews_seed = 0 then null
                     else round((rv.s + coalesce(c.rating_seed, 0) * c.reviews_seed)::numeric
                                / (rv.n + c.reviews_seed), 1) end,
      'teachers', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'role', t.role,
                          'avatar', t.avatar_url)   -- CHANGED (v20): teacher photo on the course page
                          order by t.sort, t.name), '[]'::jsonb)
                   from public.course_teachers ct join public.teachers t on t.id = ct.teacher_id
                   where ct.course_id = c.id and t.active),
      'outline', (select coalesce(jsonb_agg(jsonb_build_object('title', s.title, 'subtitle', s.subtitle,
                          'chapters', (select coalesce(jsonb_agg(ch.title order by ch.sort, ch.title), '[]'::jsonb)
                                       from public.chapters ch where ch.subject_id = s.id))
                          order by s.sort, s.title), '[]'::jsonb)
                  from public.subjects s where s.course_id = c.id)
    ) order by c.sort, c.created_at)
    from public.courses c
    left join public.batches b on b.id = c.batch_id
    cross join lateral (select count(*) as n from public.enrollments e where e.course_id = c.id) en
    cross join lateral (select count(*) as n, coalesce(sum(r.rating), 0) as s
                        from public.reviews r where r.course_id = c.id and r.status = 'approved') rv
    where c.status = 'published'), '[]'::jsonb),
  'routine',  coalesce((select jsonb_agg(jsonb_build_object('day', day_idx, 'time', time_label,
                          'subject', subject, 'kind', kind, 'teacher', teacher) order by day_idx, sort)
                        from public.routine_items where course_id is null), '[]'::jsonb),
  'marathons', coalesce((select jsonb_agg(jsonb_build_object('title', title, 'descr', descr,
                          'when', when_label, 'teacher', teacher) order by sort, title)
                         from public.marathons where active), '[]'::jsonb),
  'books',    coalesce((select jsonb_agg(jsonb_build_object('id', id, 'title', title, 'subtitle', subtitle,
                          'author', author, 'cat', cat, 'status', status, 'price', price, 'old_price', old_price,
                          'pages', pages, 'rating', rating, 'reviews', reviews, 'tag', tag,
                          'color_a', color_a, 'color_b', color_b, 'symbol', symbol,
                          'cover', cover,                            -- CHANGED (B-01): real cover image
                          'gallery', coalesce(gallery, '{}'::text[]),   -- CHANGED (step43): extra book pictures (back cover, inside pages)
                          'description', description, 'features', features) order by sort, title)
                        from public.books where status in ('pub', 'soon')), '[]'::jsonb),
  'testimonials', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'badge', badge, 'quote', quote)
                          order by sort, name) from public.testimonials where active), '[]'::jsonb),
  -- CHANGED (MCQ): published, in-window exams from the step7 server-graded engine.
  -- Answers are NOT here - questions/keys are delivered only by start_exam after login.
  'mcq_exams', coalesce((select jsonb_agg(jsonb_build_object(
                          'id', e.id, 'title', e.title, 'class_name', e.class_name,
                          'subject', e.subject, 'topic', e.topic, 'exam_type', e.exam_type,
                          'duration_min', e.duration_min, 'max_attempts', e.max_attempts, 'neg_mark', e.neg_mark,
                          'starts_at', e.starts_at, 'ends_at', e.ends_at, 'pre_minutes', e.pre_minutes,
                          'live_state', e.live_state, 'server_now', now(),
                          'questions', (select count(*) from public.mcq_questions q where q.exam_id = e.id))
                        order by e.starts_at nulls last, e.title)
                        from public.mcq_exams e
                        where e.published
                          and (e.ends_at is null or e.ends_at >= now())), '[]'::jsonb)
);
$$;
revoke all on function public.get_public_site() from public;
grant execute on function public.get_public_site() to anon, authenticated;
