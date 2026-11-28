\set ON_ERROR_STOP on
\echo '=== Step 54 advisor security & performance checks ==='

-- 1. Zero public functions with mutable search_path
select count(*) as mutable_fn_cnt
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.prokind = 'f'
  and (p.proconfig is null or not exists (
    select 1 from unnest(p.proconfig) c where c like 'search_path=%'
  )) \gset
do $$ begin
  assert :mutable_fn_cnt = 0, 'Expected 0 public functions without search_path, got ' || :mutable_fn_cnt;
end $$;

-- 2. gw_origin_allowed not executable by anon or authenticated
select has_function_privilege('anon', 'public.gw_origin_allowed(text)', 'EXECUTE') as anon_gw_orig,
       has_function_privilege('authenticated', 'public.gw_origin_allowed(text)', 'EXECUTE') as auth_gw_orig \gset
do $$ begin
  assert not :'anon_gw_orig'::boolean and not :'auth_gw_orig'::boolean, 'gw_origin_allowed must not be executable by anon/authenticated';
end $$;

-- 3. audit_log_archive has a primary key
select count(*) as arch_pk
from pg_constraint
where conrelid = 'public.audit_log_archive'::regclass and contype = 'p' \gset
do $$ begin
  assert :arch_pk = 1, 'audit_log_archive missing primary key';
end $$;

-- 4. Zero duplicate permissive policies for the same table + command + role
select count(*) as dup_pol_cnt from (
  select tablename, cmd, unnest(roles) as r, count(*) as c
  from pg_policies
  where schemaname = 'public' and permissive = 'PERMISSIVE'
  group by 1, 2, 3
  having count(*) > 1
) d \gset
do $$ begin
  assert :dup_pol_cnt = 0, 'Expected 0 duplicate permissive RLS policies, got ' || :dup_pol_cnt;
end $$;

\echo 'PASS: step54 advisor security & performance checks'
