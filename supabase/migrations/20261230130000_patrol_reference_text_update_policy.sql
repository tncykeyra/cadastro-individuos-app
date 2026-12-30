begin;
drop policy if exists patrol_road_entries_update_own on public.patrol_road_entries;
create policy patrol_road_entries_update_own on public.patrol_road_entries
 for update to authenticated
 using (user_id=(select auth.uid()) and city_id=public.current_city_id() and public.can_access_city(city_id))
 with check (user_id=(select auth.uid()) and city_id=public.current_city_id() and public.can_access_city(city_id)
 and exists(select 1 from public.patrol_sessions s where s.id=session_id and s.user_id=(select auth.uid()) and s.city_id=public.current_city_id() and s.status in ('active','completed')));
grant update (reference) on public.patrol_road_entries to authenticated;
notify pgrst, 'reload schema';
commit;
