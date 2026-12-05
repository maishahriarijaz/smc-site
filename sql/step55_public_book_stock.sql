-- Step 55: Expose live available book stock in get_public_site() and sync clean gateway copy defaults
-- Run in Supabase SQL Editor once. Keeps all existing fields and adds `stock` per book (accounting for pending orders).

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
                          'avatar', t.avatar_url)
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
  'books',    coalesce((select jsonb_agg(jsonb_build_object('id', bk.id, 'title', bk.title, 'subtitle', bk.subtitle,
                          'author', bk.author, 'cat', bk.cat, 'status', bk.status, 'price', bk.price, 'old_price', bk.old_price,
                          'pages', bk.pages, 'rating', bk.rating, 'reviews', bk.reviews, 'tag', bk.tag,
                          'stock', greatest(bk.stock - coalesce((
                            select sum((e->>'qty')::int)
                            from public.book_orders bo, jsonb_array_elements(bo.items) e
                            where bo.status = 'pending' and e->>'id' = bk.id
                          ), 0), 0),
                          'color_a', bk.color_a, 'color_b', bk.color_b, 'symbol', bk.symbol,
                          'cover', bk.cover,
                          'gallery', coalesce(bk.gallery, '{}'::text[]),
                          'description', bk.description, 'features', bk.features) order by bk.sort, bk.title)
                        from public.books bk where bk.status in ('pub', 'soon')), '[]'::jsonb),
  'testimonials', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'badge', badge, 'quote', quote)
                          order by sort, name) from public.testimonials where active), '[]'::jsonb),
  'mcq_exams', coalesce((select jsonb_agg(jsonb_build_object(
                          'id', e.id, 'title', e.title, 'class_name', e.class_name,
                          'audience', e.audience, 'subject', e.subject, 'topic', e.topic,
                          'duration_min', e.duration_min, 'neg_mark', e.neg_mark,
                          'pre_minutes', e.pre_minutes,
                          'starts_at', e.starts_at, 'ends_at', e.ends_at,
                          'questions', (select count(*) from public.mcq_questions q where q.exam_id = e.id),
                          'state', case when now() < e.starts_at then 'upcoming'
                                        when now() <= public.mcq_deadline(e.starts_at, e.ends_at, e.duration_min) then 'open'
                                        else 'finished' end
                        ) order by e.starts_at)
                        from public.mcq_exams e
                        where e.published and e.audience = 'public'
                          and now() <= public.mcq_deadline(e.starts_at, e.ends_at, e.duration_min)), '[]'::jsonb)
);
$$;

revoke all on function public.get_public_site() from public;
grant execute on function public.get_public_site() to anon, authenticated;
