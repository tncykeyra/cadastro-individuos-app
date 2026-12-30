begin;

-- This routine is invoked by pg_cron as postgres. It must not be callable
-- through PostgREST by every authenticated application user.
revoke execute on function public.purge_expired_operational_productivity_reports() from authenticated;

-- Dedicated leading-column indexes support FK maintenance and city-scoped
-- patrol queries without changing row-level access rules.
create index if not exists patrol_road_entries_city_id_idx
  on public.patrol_road_entries(city_id);
create index if not exists patrol_sessions_city_id_idx
  on public.patrol_sessions(city_id);
create index if not exists patrol_points_city_id_idx
  on public.patrol_points(city_id);

commit;
