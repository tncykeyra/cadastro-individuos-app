begin;

create table if not exists public.patrol_road_entries (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.patrol_sessions(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete restrict,
  city_id uuid not null default public.current_city_id() references public.cities(id) on delete restrict,
  street text not null check (length(trim(street)) between 1 and 300),
  recorded_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists patrol_road_entries_session_time_idx
  on public.patrol_road_entries(session_id, recorded_at asc);
create index if not exists patrol_road_entries_user_city_time_idx
  on public.patrol_road_entries(user_id, city_id, recorded_at desc);

alter table public.patrol_road_entries enable row level security;

drop policy if exists patrol_road_entries_select_own on public.patrol_road_entries;
create policy patrol_road_entries_select_own on public.patrol_road_entries
  for select to authenticated
  using (user_id = (select auth.uid()) and city_id = public.current_city_id() and public.can_access_city(city_id));

drop policy if exists patrol_road_entries_insert_active on public.patrol_road_entries;
create policy patrol_road_entries_insert_active on public.patrol_road_entries
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and city_id = public.current_city_id()
    and public.can_access_city(city_id)
    and exists (
      select 1 from public.patrol_sessions s
      where s.id = session_id and s.user_id = (select auth.uid())
        and s.city_id = public.current_city_id() and s.status = 'active'
    )
  );

grant select, insert on public.patrol_road_entries to authenticated;

notify pgrst, 'reload schema';

commit;
