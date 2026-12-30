begin;
select plan(7);

select ok(
  to_regclass('public.operational_productivity_reports') is not null,
  'operational productivity report table exists'
);
select ok(
  (select relrowsecurity from pg_class where oid='public.operational_productivity_reports'::regclass),
  'row level security is enabled'
);
select ok(
  exists(select 1 from pg_policies where schemaname='public' and tablename='operational_productivity_reports'
    and policyname='operational_productivity_select_own'
    and qual like '%auth.uid%' and qual like '%expires_at%'),
  'users can select only their own unexpired reports'
);
select ok(
  exists(select 1 from pg_policies where schemaname='public' and tablename='operational_productivity_reports'
    and policyname='operational_productivity_insert_own'
    and with_check like '%auth.uid%' and with_check like '%10000000-0000-4000-8000-000000000001%'),
  'insert policy restricts owner and Lençóis Paulista'
);
select ok(
  pg_get_functiondef('public.guard_operational_productivity_report()'::regprocedure) like '%old.expires_at%'
    and pg_get_functiondef('public.guard_operational_productivity_report()'::regprocedure) like '%interval ''24 hours''%',
  'update preserves original 24-hour expiry'
);
select ok(
  exists(select 1 from pg_trigger where tgrelid='public.operational_productivity_reports'::regclass
    and tgname='guard_operational_productivity_report' and not tgisinternal),
  'database trigger controls owner, city and expiry'
);
select ok(
  not has_function_privilege('authenticated','public.purge_expired_operational_productivity_reports()','EXECUTE'),
  'authenticated users cannot invoke expiry cleanup; cron runs as postgres'
);

select * from finish();
rollback;
