begin;

alter table public.patrol_road_entries
  add column if not exists latitude double precision,
  add column if not exists longitude double precision,
  add column if not exists reference_latitude double precision,
  add column if not exists reference_longitude double precision,
  add column if not exists reference_source text;

alter table public.patrol_road_entries
  drop constraint if exists patrol_road_entries_coordinates_pair,
  add constraint patrol_road_entries_coordinates_pair check (
    (latitude is null and longitude is null) or
    (latitude between -90 and 90 and longitude between -180 and 180)
  ),
  drop constraint if exists patrol_road_entries_reference_coordinates_pair,
  add constraint patrol_road_entries_reference_coordinates_pair check (
    (reference_latitude is null and reference_longitude is null) or
    (reference_latitude between -90 and 90 and reference_longitude between -180 and 180)
  ),
  drop constraint if exists patrol_road_entries_reference_source_check,
  add constraint patrol_road_entries_reference_source_check check (
    reference_source is null or reference_source in ('automatic','manual')
  );

drop policy if exists patrol_road_entries_update_own on public.patrol_road_entries;
create policy patrol_road_entries_update_own on public.patrol_road_entries
  for update to authenticated
  using (
    user_id = (select auth.uid())
    and city_id = public.current_city_id()
    and public.can_access_city(city_id)
  )
  with check (
    user_id = (select auth.uid())
    and city_id = public.current_city_id()
    and public.can_access_city(city_id)
    and exists (
      select 1 from public.patrol_sessions s
      where s.id = session_id
        and s.user_id = (select auth.uid())
        and s.city_id = public.current_city_id()
        and s.status in ('active','completed')
    )
  );

grant update (reference, reference_latitude, reference_longitude, reference_source)
  on public.patrol_road_entries to authenticated;

notify pgrst, 'reload schema';

commit;
