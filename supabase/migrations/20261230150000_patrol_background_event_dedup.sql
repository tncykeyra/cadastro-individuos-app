begin;
alter table public.patrol_road_entries add column if not exists source_event_id text;
create unique index if not exists patrol_road_entries_session_source_event_uidx on public.patrol_road_entries(session_id,source_event_id);
grant insert (session_id,user_id,city_id,street,neighborhood,reference,recorded_at,source_event_id) on public.patrol_road_entries to authenticated;
notify pgrst, 'reload schema';
commit;
