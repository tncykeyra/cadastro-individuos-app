begin;
alter table public.patrol_road_entries
  add column if not exists neighborhood text
  check (neighborhood is null or length(neighborhood) <= 200);
notify pgrst, 'reload schema';
commit;
