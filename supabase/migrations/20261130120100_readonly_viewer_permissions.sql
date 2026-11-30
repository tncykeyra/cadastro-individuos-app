begin;

alter table public.authorized_emails add column if not exists display_name text not null default '';

-- A viewer can read data in an assigned city, but cannot mutate any record.
alter table public.city_memberships drop constraint if exists city_memberships_role_check;
alter table public.city_memberships add constraint city_memberships_role_check
  check (role in ('operator','admin','master','viewer'));
alter table public.city_memberships drop constraint if exists city_memberships_master_role_check;
alter table public.city_memberships add constraint city_memberships_master_role_check
  check ((is_master and role='master') or (not is_master and role in ('operator','admin','viewer')));

create or replace function public.can_use_app()
returns boolean
language sql stable security definer
set search_path=''
as $$
  select (
      coalesce((select auth.jwt()->'app_metadata'->>'provider')='google',false)
      or (
        coalesce((select auth.jwt()->'app_metadata'->>'provider')='email',false)
        and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='viewer')
      )
    )
    and exists(
      select 1 from public.profiles p
      where p.id=(select auth.uid()) and p.role in ('operator','admin','viewer')
        and p.active_city_id is not null
    )
    and (
      public.is_master_admin()
      or exists(
        select 1 from public.city_memberships m
        where m.user_id=(select auth.uid())
          and m.city_id=public.current_city_id()
          and m.role in ('operator','admin','viewer')
      )
    )
$$;

create or replace function public.can_write_app()
returns boolean
language sql stable security definer
set search_path=''
as $$
  select public.can_use_app()
    and exists(
      select 1 from public.city_memberships m
      where m.user_id=(select auth.uid())
        and m.city_id=public.current_city_id()
        and m.role in ('operator','admin','master')
    )
    and exists(
      select 1 from public.profiles p
      where p.id=(select auth.uid()) and p.role in ('operator','admin')
    )
$$;
revoke all on function public.can_write_app() from public, anon;
grant execute on function public.can_write_app() to authenticated;

-- This trigger is an additional server-side barrier for every city-scoped table.
-- It also protects writes performed through SECURITY DEFINER RPCs.
create or replace function public.guard_readonly_viewer_write()
returns trigger
language plpgsql
security definer
set search_path=''
as $$
begin
  if (select auth.uid()) is not null and not public.can_write_app() then
    raise exception 'Seu perfil permite somente consultar os dados. Não é permitido incluir, editar ou excluir registros.'
      using errcode='42501';
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function public.guard_readonly_viewer_write() from public, anon, authenticated;

do $$
declare t record;
begin
  for t in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid=c.relnamespace
    join pg_attribute a on a.attrelid=c.oid and a.attname='city_id' and not a.attisdropped
    where n.nspname='public' and c.relkind='r'
  loop
    execute format('drop trigger if exists guard_readonly_viewer_write on public.%I',t.relname);
    execute format(
      'create trigger guard_readonly_viewer_write before insert or update or delete on public.%I for each row execute function public.guard_readonly_viewer_write()',
      t.relname
    );
  end loop;
end;
$$;

-- Block storage mutations for viewers. Reads continue to follow the existing
-- city-scoped storage policies.
drop policy if exists viewer_storage_insert_guard on storage.objects;
create policy viewer_storage_insert_guard on storage.objects as restrictive
for insert to authenticated
with check (
  public.can_write_app()
);
drop policy if exists viewer_storage_update_guard on storage.objects;
create policy viewer_storage_update_guard on storage.objects as restrictive
for update to authenticated
using (
  bucket_id not in ('people-photos','warrant-documents','fiscalization-guides')
  or public.can_write_app()
)
with check (
  bucket_id not in ('people-photos','warrant-documents','fiscalization-guides')
  or public.can_write_app()
);
drop policy if exists viewer_storage_delete_guard on storage.objects;
create policy viewer_storage_delete_guard on storage.objects as restrictive
for delete to authenticated
using (
  bucket_id not in ('people-photos','warrant-documents','fiscalization-guides')
  or public.can_write_app()
);

commit;
