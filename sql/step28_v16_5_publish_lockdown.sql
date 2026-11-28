-- ============================================================================================
-- Step 28 (v16.5 "publish lockdown") — run once AFTER step25 / step26 / step27. Safe to re-run.
--
-- Closes the publish-blocking findings of the v16.4 audit that live in the database:
--   B-01  books.cover column + get_public_site returns it (real cover images end to end)
--   B-02  pub.payment settings row: the manual bKash / Nagad / Rocket numbers used by book checkout
--   C-03  purge 'Card' from create_course_order (books: COD + manual bKash/Nagad/Rocket only;
--         courses: bKash / Nagad / Rocket via the gateway only — no card processor exists)
--   C-01  gw_settings.origins must contain the site origin BEFORE the first real checkout
--   MCQ   get_public_site now serves published, in-window MCQ exams (step7 engine) to the main site
--   QoL   deleting an MCQ exam now removes its attempts too (attempts.exam_id -> ON DELETE CASCADE)
-- ============================================================================================

-- ------------------------------------------------------------------------------------------------
-- 1) B-01: real book cover image
-- ------------------------------------------------------------------------------------------------
alter table public.books add column if not exists cover text;

-- ------------------------------------------------------------------------------------------------
-- 2) get_public_site: add books.cover + publish the MCQ exam list for the main site.
--    Recreated from step2 with exactly two changes (marked CHANGED).
-- ------------------------------------------------------------------------------------------------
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
      'teachers', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'role', t.role)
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
                          'description', description, 'features', features) order by sort, title)
                        from public.books where status in ('pub', 'soon')), '[]'::jsonb),
  'testimonials', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'badge', badge, 'quote', quote)
                          order by sort, name) from public.testimonials where active), '[]'::jsonb),
  -- CHANGED (MCQ): published, in-window exams from the step7 server-graded engine.
  -- Answers are NOT here - questions/keys are delivered only by start_exam after login.
  'mcq_exams', coalesce((select jsonb_agg(jsonb_build_object(
                          'id', e.id, 'title', e.title, 'class_name', e.class_name,
                          'duration_min', e.duration_min, 'max_attempts', e.max_attempts, 'neg_mark', e.neg_mark,
                          'starts_at', e.starts_at, 'ends_at', e.ends_at,
                          'questions', (select count(*) from public.mcq_questions q where q.exam_id = e.id))
                        order by e.starts_at nulls last, e.title)
                        from public.mcq_exams e
                        where e.published
                          and (e.starts_at is null or e.starts_at <= now())
                          and (e.ends_at is null or e.ends_at >= now())), '[]'::jsonb)
);
$$;
revoke all on function public.get_public_site() from public;
grant execute on function public.get_public_site() to anon, authenticated;

-- ------------------------------------------------------------------------------------------------
-- 3) B-02: manual book-payment numbers ("Send Money" box in book checkout).
--    Book checkout reads settings.payment.{bkash|nagad|rocket}. The row below is seeded from the
--    gateway numbers if they exist, otherwise empty (methods show "শীঘ্রই আসছে" until filled).
--    AFTER CHANGING THE GATEWAY NUMBERS IN ADMIN, RE-RUN the sync below (or edit the numbers in
--    Admin → Website Settings if a pub.payment editor is added later).
-- ------------------------------------------------------------------------------------------------
insert into public.site_settings(key, value)
select 'pub.payment',
       jsonb_build_object('bkash', coalesce(g.numbers->>'bkash', ''),
                          'nagad', coalesce(g.numbers->>'nagad', ''),
                          'rocket', coalesce(g.numbers->>'rocket', ''))
from public.gw_settings g where g.id
on conflict (key) do nothing;

-- Manual sync (run any time the gateway numbers change and you want the book box to match):
--   update public.site_settings s set value = jsonb_build_object(
--            'bkash',  coalesce(g.numbers->>'bkash',''),
--            'nagad',  coalesce(g.numbers->>'nagad',''),
--            'rocket', coalesce(g.numbers->>'rocket',''))
--   from public.gw_settings g where s.key = 'pub.payment' and g.id;

-- ------------------------------------------------------------------------------------------------
-- 4) C-03: purge 'Card' — no card page, processor or instructions exists; a Card order just sits
--    pending forever. From now on the server accepts ONLY bKash / Nagad / Rocket for courses.
--    (create_book_order already accepts COD + bKash/Nagad/Rocket; its CHECK is tightened below.)
-- ------------------------------------------------------------------------------------------------
create or replace function public.create_course_order(p_course text, p_method text, p_phone text, p_code text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); c public.courses; ex public.orders; has_ex boolean; pr public.profiles;
        disc int := 0; v jsonb; cv jsonb := null; oid text; code text := upper(trim(coalesce(p_code, '')));
        free boolean;
begin
  if uid is null then return jsonb_build_object('ok', false, 'msg', 'আগে লগইন করুন'); end if;
  perform pg_advisory_xact_lock(hashtext(uid::text || coalesce(p_course, '')));
  select * into c from public.courses where id = p_course and status = 'published';
  if not found then return jsonb_build_object('ok', false, 'msg', 'কোর্সটি পাওয়া যায়নি'); end if;
  if exists (select 1 from public.enrollments where user_id = uid and course_id = c.id) then
    return jsonb_build_object('ok', false, 'msg', 'এই কোর্সটি আগেই কেনা আছে'); end if;
  select * into ex from public.orders
    where user_id = uid and course_id = c.id and type = 'course' and status = 'pending'
    order by created_at desc limit 1;
  has_ex := found;

  -- evaluate the coupon now, unless this is the SAME coupon already attached to the pending order
  if code <> '' and not (has_ex and ex.coupon_code is not distinct from code) then
    v := public.validate_coupon(code, c.price);
    if coalesce((v->>'ok')::boolean, false) then disc := coalesce((v->>'discount')::int, 0);
    else cv := v; end if;                                   -- reported below, after the usual checks
  end if;
  free := c.price > 0 and disc >= c.price;                  -- the coupon covers the whole price

  if has_ex and not free then
    return jsonb_build_object('ok', true, 'id', ex.id, 'amount', ex.amount, 'existing', true); end if;

  if free then
    -- an older, still-pending order for this course is closed; its coupon (if any) is given back, once
    if has_ex then
      update public.orders set status = 'failed' where id = ex.id;
      if ex.coupon_code is not null and not ex.coupon_refunded then
        update public.coupons cp set used = greatest(cp.used - 1, 0) where cp.code = ex.coupon_code;
        delete from public.coupon_uses cu where cu.code = ex.coupon_code and cu.user_id = uid;
        update public.orders set coupon_refunded = true where id = ex.id;
      end if;
    end if;
    select * into pr from public.profiles where id = uid;
    oid := 'TRX' || upper(substr(md5(random()::text || clock_timestamp()::text || uid::text), 1, 9));
    insert into public.orders(id, user_id, type, item, course_id, amount, method, status, student_name, phone, coupon_code)
      values (oid, uid, 'course', c.title, c.id, 0, 'Coupon', 'success', pr.name,
              case when coalesce(p_phone, '') ~ '^01[3-9][0-9]{8}$' then p_phone else pr.phone end, code);
    perform public.redeem_coupon(code);                      -- raises if the limit ran out meanwhile -> everything rolls back
    insert into public.enrollments(user_id, course_id, source, granted_by)
      values (uid, c.id, 'payment', null) on conflict (user_id, course_id) do nothing;
    return jsonb_build_object('ok', true, 'id', oid, 'amount', 0, 'free', true, 'course', c.id);
  end if;

  -- ---- ordinary paid order (unchanged from step25/26, minus 'Card') ----
  if (select count(*) from public.orders where user_id = uid and status = 'pending') >= 5 then
    return jsonb_build_object('ok', false, 'msg', 'অনেকগুলো অর্ডার অনুমোদনের অপেক্ষায় আছে'); end if;
  if p_method is null or p_method not in ('bKash', 'Nagad', 'Rocket') then
    return jsonb_build_object('ok', false, 'msg', 'পেমেন্ট মাধ্যম সঠিক নয়'); end if;
  if coalesce(p_phone, '') !~ '^01[3-9][0-9]{8}$' then
    return jsonb_build_object('ok', false, 'msg', 'পেমেন্ট নম্বর সঠিক নয়'); end if;
  if cv is not null then return cv; end if;
  select * into pr from public.profiles where id = uid;
  oid := 'TRX' || upper(substr(md5(random()::text || clock_timestamp()::text || uid::text), 1, 9));
  insert into public.orders(id, user_id, type, item, course_id, amount, method, status, student_name, phone, coupon_code)
    values (oid, uid, 'course', c.title, c.id, greatest(c.price - disc, 0), p_method, 'pending', pr.name, p_phone,
            case when disc > 0 then code else null end);
  if disc > 0 then perform public.redeem_coupon(code); end if;
  return jsonb_build_object('ok', true, 'id', oid, 'amount', greatest(c.price - disc, 0));
end $$;
revoke all on function public.create_course_order(text, text, text, text) from public, anon;
grant execute on function public.create_course_order(text, text, text, text) to authenticated;

-- Book orders: COD + manual bKash/Nagad/Rocket ONLY (drops the 'Binance' value step25 allowed;
-- the checkout UI never offered it and no book-gateway flow exists).
alter table public.book_orders drop constraint if exists book_orders_method_check;
alter table public.book_orders add constraint book_orders_method_check
  check (method in ('COD','bKash','Nagad','Rocket'));

-- ------------------------------------------------------------------------------------------------
-- 5) MCQ: deleting an exam also removes its attempts (previously blocked by the default NO ACTION
--    FK once a single student had attempted it).
-- ------------------------------------------------------------------------------------------------
alter table public.mcq_attempts drop constraint if exists mcq_attempts_exam_id_fkey;
alter table public.mcq_attempts add constraint mcq_attempts_exam_id_fkey
  foreign key (exam_id) references public.mcq_exams(id) on delete cascade;

-- ------------------------------------------------------------------------------------------------
-- 6) C-01 — REQUIRED ONE-TIME CONFIGURATION (do this BEFORE the first real checkout):
--    the gateway rejects every return URL that is not in gw_settings.origins. The site's own
--    origin is always allowed, but add the domain variants anyway (and www / apex as needed).
--    Replace the two domains below with the REAL ones, uncomment, and run once:
--
-- update public.gw_settings
--    set origins = (select coalesce(jsonb_agg(distinct o), '[]'::jsonb)
--                     from jsonb_array_elements(origins || '["https://yourdomain.com","https://www.yourdomain.com"]'::jsonb) o)
--  where id;
--
--    Verify with:  select origins from public.gw_settings;
--    (The same list can be managed at runtime in Admin → Website Settings → allowed origins.)
-- ------------------------------------------------------------------------------------------------
