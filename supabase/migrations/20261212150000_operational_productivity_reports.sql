begin;

create table if not exists public.operational_productivity_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  city_id uuid not null default public.current_city_id() references public.cities(id) on delete restrict,
  rso text not null default '',
  team jsonb not null default '[]'::jsonb,
  metrics jsonb not null default '{}'::jsonb,
  notes text not null default '',
  total_points integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours'),
  constraint operational_productivity_rso_length check (char_length(rso) <= 80),
  constraint operational_productivity_team_array check (jsonb_typeof(team) = 'array'),
  constraint operational_productivity_metrics_object check (jsonb_typeof(metrics) = 'object'),
  constraint operational_productivity_points_nonnegative check (total_points >= 0)
);

create index if not exists operational_productivity_owner_expiry_idx
  on public.operational_productivity_reports(user_id, expires_at desc);
create index if not exists operational_productivity_city_created_idx
  on public.operational_productivity_reports(city_id, created_at desc);

alter table public.operational_productivity_reports enable row level security;

drop policy if exists operational_productivity_select_own on public.operational_productivity_reports;
create policy operational_productivity_select_own
  on public.operational_productivity_reports for select to authenticated
  using (
    user_id = (select auth.uid())
    and city_id = '10000000-0000-4000-8000-000000000001'::uuid
    and expires_at > now()
    and public.can_access_city(city_id)
  );

drop policy if exists operational_productivity_insert_own on public.operational_productivity_reports;
create policy operational_productivity_insert_own
  on public.operational_productivity_reports for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and city_id = '10000000-0000-4000-8000-000000000001'::uuid
    and public.can_access_city(city_id)
  );

drop policy if exists operational_productivity_update_own on public.operational_productivity_reports;
create policy operational_productivity_update_own
  on public.operational_productivity_reports for update to authenticated
  using (
    user_id = (select auth.uid())
    and city_id = '10000000-0000-4000-8000-000000000001'::uuid
    and expires_at > now()
    and public.can_access_city(city_id)
  )
  with check (
    user_id = (select auth.uid())
    and city_id = '10000000-0000-4000-8000-000000000001'::uuid
    and public.can_access_city(city_id)
  );

drop policy if exists operational_productivity_delete_own on public.operational_productivity_reports;
create policy operational_productivity_delete_own
  on public.operational_productivity_reports for delete to authenticated
  using (
    user_id = (select auth.uid())
    and city_id = '10000000-0000-4000-8000-000000000001'::uuid
    and public.can_access_city(city_id)
  );

create or replace function public.guard_operational_productivity_report()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Sessão autenticada obrigatória.' using errcode='42501';
  end if;

  if tg_op = 'INSERT' then
    new.user_id := (select auth.uid());
    new.city_id := public.current_city_id();
    if new.city_id <> '10000000-0000-4000-8000-000000000001'::uuid then
      raise exception 'Produtividade operacional disponível somente para Lençóis Paulista.' using errcode='42501';
    end if;
    new.created_at := now();
    new.expires_at := new.created_at + interval '24 hours';
    new.updated_at := new.created_at;
  else
    if old.user_id <> (select auth.uid()) or old.city_id <> public.current_city_id() then
      raise exception 'Não é permitido alterar relatório de outro usuário.' using errcode='42501';
    end if;
    if old.expires_at <= now() then
      raise exception 'Este relatório expirou após 24 horas.' using errcode='22023';
    end if;
    new.user_id := old.user_id;
    new.city_id := old.city_id;
    new.created_at := old.created_at;
    new.expires_at := old.expires_at;
    new.updated_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists guard_operational_productivity_report on public.operational_productivity_reports;
create trigger guard_operational_productivity_report
before insert or update on public.operational_productivity_reports
for each row execute function public.guard_operational_productivity_report();

create or replace function public.purge_expired_operational_productivity_reports()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare removed_count integer;
begin
  if (select auth.uid()) is null then
    raise exception 'Sessão autenticada obrigatória.' using errcode='42501';
  end if;
  delete from public.operational_productivity_reports where expires_at <= now();
  get diagnostics removed_count = row_count;
  return removed_count;
end;
$$;

revoke all on function public.purge_expired_operational_productivity_reports() from public, anon;
grant execute on function public.purge_expired_operational_productivity_reports() to authenticated;

grant select, insert, update, delete on public.operational_productivity_reports to authenticated;

commit;
