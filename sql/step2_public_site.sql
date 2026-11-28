-- ============================================================
-- Shafik Math Care — Step 2: Public site (Supabase / Postgres)
-- Run once in: Supabase Dashboard > SQL Editor  (after Step 1)
-- Safe to re-run: every statement is idempotent, and the base rows never
-- overwrite anything you have edited.
--
-- Adds:  books, marathons, testimonials tables + extra course columns
--        public RPC  get_public_site()  (one call = whole public site)
--        base data: the batch list (there is no demo content; sample rows from the old step2b seed are removed by step49)
-- Fixes: site_settings and routine_items were readable by anyone (Step 1)
-- ============================================================

-- ---------- 1. extra columns ----------
alter table public.courses
  add column if not exists short_title text,                       -- breadcrumb / search name
  add column if not exists about jsonb not null default '[]'::jsonb,    -- ["para", "para", ...]
  add column if not exists faq jsonb not null default '[]'::jsonb,      -- [["question","answer"], ...] (course-specific; general FAQ is in settings)
  add column if not exists bundles jsonb not null default '[]'::jsonb,  -- [{"code","name","grad"}, ...]
  add column if not exists rating_seed numeric(2,1) check (rating_seed is null or rating_seed between 0 and 5),
  add column if not exists reviews_seed int not null default 0 check (reviews_seed >= 0);
-- shown rating = (approved review ratings + rating_seed*reviews_seed) / (approved count + reviews_seed)

alter table public.subjects
  add column if not exists subtitle text;                          -- "{n}টি চ্যাপ্টার · ..." ({n} = chapter count)

-- ---------- 2. new tables ----------
create table if not exists public.books (
  id text primary key check (id ~ '^[a-z0-9-]+$'),
  title text not null, subtitle text, author text, cat text,
  status text not null default 'soon' check (status in ('pub','soon','hidden')),
  price int not null default 0, old_price int not null default 0, pages int,
  rating numeric(2,1) not null default 0, reviews int not null default 0,
  tag text,
  color_a text check (color_a is null or color_a ~ '^#[0-9a-fA-F]{3,8}$'),
  color_b text check (color_b is null or color_b ~ '^#[0-9a-fA-F]{3,8}$'),
  symbol text, description text, features jsonb not null default '[]'::jsonb,
  stock int not null default 0, waitlist int not null default 0,
  sort int not null default 0, created_at timestamptz not null default now()
);
create table if not exists public.marathons (
  id uuid primary key default gen_random_uuid(),
  title text not null, descr text, when_label text, teacher text,
  sort int not null default 0, active boolean not null default true
);
create table if not exists public.testimonials (
  id uuid primary key default gen_random_uuid(),
  name text not null, badge text, quote text not null,
  sort int not null default 0, active boolean not null default true
);

alter table public.books        enable row level security;
alter table public.marathons    enable row level security;
alter table public.testimonials enable row level security;

drop policy if exists books_read  on public.books;
drop policy if exists books_admin on public.books;
create policy books_read  on public.books for select using (status <> 'hidden' or public.is_admin());
create policy books_admin on public.books for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists marathons_read  on public.marathons;
drop policy if exists marathons_admin on public.marathons;
create policy marathons_read  on public.marathons for select using (active or public.is_admin());
create policy marathons_admin on public.marathons for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists testimonials_read  on public.testimonials;
drop policy if exists testimonials_admin on public.testimonials;
create policy testimonials_read  on public.testimonials for select using (active or public.is_admin());
create policy testimonials_admin on public.testimonials for all using (public.is_admin()) with check (public.is_admin());

drop trigger if exists books_audit on public.books;
create trigger books_audit after insert or update or delete on public.books
  for each row execute function public.audit();

-- ---------- 3. tighten two Step 1 policies ----------
-- Settings are public only when the key starts with 'pub.' — so a secret
-- stored by mistake in site_settings can never leak to visitors.
drop policy if exists site_settings_read on public.site_settings;
create policy site_settings_read on public.site_settings for select
  using (key like 'pub.%' or public.is_admin());

-- Live-class join links must not be readable by the public.
drop policy if exists routine_items_read on public.routine_items;
create policy routine_items_read on public.routine_items for select using (
  public.is_admin()
  or (auth.uid() is not null and (course_id is null or public.has_course_access(course_id))));

-- ---------- 4. one call for the whole public site ----------
-- Returns only public-safe data. Never returns lectures, links, students or orders.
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
                          'description', description, 'features', features) order by sort, title)
                        from public.books where status in ('pub', 'soon')), '[]'::jsonb),
  'testimonials', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'badge', badge, 'quote', quote)
                          order by sort, name) from public.testimonials where active), '[]'::jsonb)
);
$$;
revoke all on function public.get_public_site() from public;
grant execute on function public.get_public_site() to anon, authenticated;


-- ============================================================
-- 5. BASE DATA — batch names only (the admin needs them to create a course).
--    Demo courses, teachers, books and sample texts are NOT loaded here any more:
--    the old step2b_demo_seed.sql was removed in v36; a database that loaded it can be cleaned with step49_remove_demo_data.sql.
-- ============================================================

insert into public.batches (name, sort) values
  ('SSC 2027', 1),
  ('SSC 2028', 2),
  ('SSC 2029', 3),
  ('SSC 2030', 4),
  ('HSC 2027', 5),
  ('HSC 2028', 6),
  ('HSC 2029', 7),
  ('HSC 2030', 8)
on conflict (name) do nothing;


-- ============================================================
-- Check it worked (should return a JSON object with your site data):
--   select jsonb_pretty(public.get_public_site());
-- Then copy your Project URL and anon key (Settings > API) into the
-- SMC_CONFIG block at the top of the HTML file.
-- Public settings keys must start with 'pub.' (pub.home, pub.contact, ...).
-- ============================================================
