begin;

alter table public.patrol_road_entries
  add column if not exists neighborhood text,
  add column if not exists reference text;

alter table public.patrol_road_entries
  drop constraint if exists patrol_road_entries_neighborhood_length,
  add constraint patrol_road_entries_neighborhood_length
    check (neighborhood is null or length(trim(neighborhood)) between 1 and 200),
  drop constraint if exists patrol_road_entries_reference_length,
  add constraint patrol_road_entries_reference_length
    check (reference is null or length(trim(reference)) between 1 and 300);

notify pgrst, 'reload schema';

commit;
