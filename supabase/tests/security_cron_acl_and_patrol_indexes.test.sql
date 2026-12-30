begin;
select plan(5);
select ok(not has_function_privilege('authenticated','public.purge_expired_operational_productivity_reports()','EXECUTE'),'authenticated cannot invoke the cron cleanup');
select ok(has_function_privilege('postgres','public.purge_expired_operational_productivity_reports()','EXECUTE'),'postgres retains cron execution permission');
select ok(to_regclass('public.patrol_road_entries_city_id_idx') is not null,'patrol road entries city index exists');
select ok(to_regclass('public.patrol_sessions_city_id_idx') is not null,'patrol sessions city index exists');
select ok(to_regclass('public.patrol_points_city_id_idx') is not null,'legacy patrol points city index exists');
select * from finish();
rollback;
