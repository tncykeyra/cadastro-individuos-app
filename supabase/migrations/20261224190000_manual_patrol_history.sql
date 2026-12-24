begin;

create table if not exists public.patrol_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete restrict,
  city_id uuid not null default public.current_city_id() references public.cities(id) on delete restrict,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  status text not null default 'active' check (status in ('active','completed','interrupted')),
  created_at timestamptz not null default now(),
  constraint patrol_session_end_after_start check (ended_at is null or ended_at >= started_at)
);
create index if not exists patrol_sessions_user_city_started_idx
  on public.patrol_sessions(user_id, city_id, started_at desc);
create unique index if not exists patrol_sessions_one_active_per_user_city
  on public.patrol_sessions(user_id, city_id) where status = 'active';

create table if not exists public.patrol_points (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.patrol_sessions(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete restrict,
  city_id uuid not null default public.current_city_id() references public.cities(id) on delete restrict,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  accuracy_m integer not null default 0 check (accuracy_m between 0 and 10000),
  recorded_at timestamptz not null,
  street text,
  neighborhood text,
  created_at timestamptz not null default now()
);
create index if not exists patrol_points_session_recorded_idx
  on public.patrol_points(session_id, recorded_at asc);
create unique index if not exists patrol_points_session_timestamp_unique
  on public.patrol_points(session_id, recorded_at);
create index if not exists patrol_points_user_city_recorded_idx
  on public.patrol_points(user_id, city_id, recorded_at desc);

alter table public.patrol_sessions enable row level security;
alter table public.patrol_points enable row level security;

drop policy if exists patrol_sessions_select_own on public.patrol_sessions;
create policy patrol_sessions_select_own on public.patrol_sessions
  for select to authenticated
  using (user_id = (select auth.uid()) and city_id = public.current_city_id() and public.can_access_city(city_id));

drop policy if exists patrol_sessions_insert_own on public.patrol_sessions;
create policy patrol_sessions_insert_own on public.patrol_sessions
  for insert to authenticated
  with check (user_id = (select auth.uid()) and city_id = public.current_city_id() and public.can_access_city(city_id));

drop policy if exists patrol_sessions_update_own on public.patrol_sessions;
create policy patrol_sessions_update_own on public.patrol_sessions
  for update to authenticated
  using (user_id = (select auth.uid()) and city_id = public.current_city_id() and status = 'active' and public.can_access_city(city_id))
  with check (user_id = (select auth.uid()) and city_id = public.current_city_id() and public.can_access_city(city_id));

drop policy if exists patrol_points_select_own on public.patrol_points;
create policy patrol_points_select_own on public.patrol_points
  for select to authenticated
  using (user_id = (select auth.uid()) and city_id = public.current_city_id() and public.can_access_city(city_id));

drop policy if exists patrol_points_insert_active_session on public.patrol_points;
create policy patrol_points_insert_active_session on public.patrol_points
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

grant select, insert, update on public.patrol_sessions to authenticated;
grant select, insert on public.patrol_points to authenticated;

commit;
