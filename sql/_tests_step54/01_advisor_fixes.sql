-- Step 54 advisor security & performance checks. Scratch database ONLY, read-only (catalog queries).
-- Run after step1..step54:  psql "$SCRATCH_DB_URL" -f 01_advisor_fixes.sql 2>&1 | grep -E "PASS|FAIL"
-- Plain DO blocks only: psql :variables are NOT interpolated inside $$ ... $$ bodies.
\set ON_ERROR_STOP 0
\echo '=== Step 54 advisor security & performance checks ==='

-- 1. The 8 flagged functions have a pinned search_path (lint 0011)
do $$
declare n int;
begin
  select count(*) into n
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace
    and p.proname in ('_lt_fail','_lt_locked','courses_touch_updated_at','gw_origin_of',
                      'gw_request_origin','mcq_deadline','mcq_exam_status','mcq_score')
    and exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%');
  raise notice '%', case when n = 8 then 'PASS: all 8 flagged functions have search_path pinned'
                         else 'FAIL: only ' || n || ' of 8 flagged functions have search_path pinned' end;
end $$;

-- 2. gw_origin_allowed is not executable by anon / authenticated / public (lint 0028)
do $$
declare a bool; b bool;
begin
  select has_function_privilege('anon', 'public.gw_origin_allowed(text)', 'EXECUTE'),
         has_function_privilege('authenticated', 'public.gw_origin_allowed(text)', 'EXECUTE') into a, b;
  raise notice '%', case when not a and not b then 'PASS: gw_origin_allowed is not executable by anon/authenticated'
                         else 'FAIL: gw_origin_allowed still executable (anon=' || a || ', authenticated=' || b || ')' end;
end $$;

-- 3. audit_log_archive has a primary key (lint 0004)
do $$
declare n int;
begin
  select count(*) into n from pg_constraint
  where conrelid = 'public.audit_log_archive'::regclass and contype = 'p';
  raise notice '%', case when n = 1 then 'PASS: audit_log_archive has a primary key'
                         else 'FAIL: audit_log_archive primary key count = ' || n end;
end $$;

-- 4. Every foreign key in public has a covering index (lint 0001)
do $$
declare n int; names text;
begin
  select count(*), string_agg(c.conrelid::regclass || '.' || c.conname, ', ') into n, names
  from pg_constraint c
  where c.contype = 'f' and c.connamespace = 'public'::regnamespace
    and not exists (
      select 1 from pg_index i
      where i.indrelid = c.conrelid
        and (i.indkey::int2[])[0:array_length(c.conkey, 1) - 1] = c.conkey);
  raise notice '%', case when n = 0 then 'PASS: every public foreign key has a covering index'
                         else 'FAIL: ' || n || ' unindexed foreign keys: ' || names end;
end $$;

-- 5. No public RLS policy calls auth.uid() bare; it must be wrapped as (select auth.uid()) (lint 0003)
do $$
declare n int; names text;
begin
  select count(*), string_agg(tablename || '.' || policyname, ', ') into n, names
  from pg_policies
  where schemaname = 'public'
    and (regexp_replace(coalesce(qual, '') || ' ' || coalesce(with_check, ''),
                        '\(\s*select\s+auth\.uid\(\)[^)]*\)', '', 'gi') ~* 'auth\.uid\(\)');
  raise notice '%', case when n = 0 then 'PASS: no public RLS policy calls auth.uid() unwrapped'
                         else 'FAIL: ' || n || ' policies call auth.uid() unwrapped: ' || names end;
end $$;

-- 6. No table has two permissive policies for the same command + role (lint 0006)
do $$
declare n int;
begin
  select count(*) into n from (
    select tablename, cmd, r
    from pg_policies, unnest(roles) as r
    where schemaname = 'public' and permissive = 'PERMISSIVE'
    group by 1, 2, 3 having count(*) > 1) d;
  raise notice '%', case when n = 0 then 'PASS: no duplicate permissive RLS policies'
                         else 'FAIL: ' || n || ' table/command/role combos have duplicate permissive policies' end;
end $$;
