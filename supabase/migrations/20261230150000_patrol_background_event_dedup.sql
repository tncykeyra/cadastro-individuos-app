begin;
alter table public.patrol_road_entries add column if not exists source_event_id text;
create unique index if not exists patrol_road_entries_session_source_event_uidx on public.patrol_road_entries(session_id,source_event_id);
drop policy if exists patrol_road_entries_insert_active on public.patrol_road_entries;
drop policy if exists patrol_road_entries_insert_own_session on public.patrol_road_entries;
create policy patrol_road_entries_insert_own_session on public.patrol_road_entries for insert to authenticated
 with check (user_id=(select auth.uid()) and city_id=public.current_city_id() and public.can_access_city(city_id)
 and exists(select 1 from public.patrol_sessions s where s.id=session_id and s.user_id=(select auth.uid()) and s.city_id=public.current_city_id() and s.status in ('active','completed')));
grant insert (session_id,user_id,city_id,street,neighborhood,reference,recorded_at,source_event_id) on public.patrol_road_entries to authenticated;
notify pgrst, 'reload schema';
commit;
