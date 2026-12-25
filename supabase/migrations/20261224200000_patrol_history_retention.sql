begin;

drop policy if exists patrol_sessions_delete_own on public.patrol_sessions;
create policy patrol_sessions_delete_own on public.patrol_sessions
  for delete to authenticated
  using (
    user_id = (select auth.uid())
    and city_id = public.current_city_id()
    and public.can_access_city(city_id)
    and status <> 'active'
  );

grant delete on public.patrol_sessions to authenticated;

commit;
