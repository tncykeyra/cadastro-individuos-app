begin;

-- A master account can write in any active city even when it has no explicit
-- membership row for that city. Viewers remain read-only regardless of their
-- base account role or the route used to reach a write action.
create or replace function public.can_write_app()
returns boolean
language sql stable security definer
set search_path=''
as $$
  select public.can_use_app()
    and exists(
      select 1 from public.profiles p
      where p.id=(select auth.uid()) and p.role in ('operator','admin')
    )
    and (
      public.is_master_admin()
      or exists(
        select 1 from public.city_memberships m
        where m.user_id=(select auth.uid())
          and m.city_id=public.current_city_id()
          and m.role in ('operator','admin')
      )
    )
$$;
revoke all on function public.can_write_app() from public, anon;
grant execute on function public.can_write_app() to authenticated;

-- Cover global tables as well as city-scoped tables. This closes write paths
-- through SECURITY DEFINER routines that touch profiles, authorizations, or
-- other public tables without a city_id column.
do $$
declare t record;
begin
  for t in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relkind in ('r','p') and not c.relispartition
      and not exists (
        select 1 from pg_depend d
        where d.classid='pg_class'::regclass and d.objid=c.oid and d.deptype='e'
      )
  loop
    execute format('drop trigger if exists guard_readonly_viewer_write on public.%I',t.relname);
    execute format(
      'create trigger guard_readonly_viewer_write before insert or update or delete on public.%I for each row execute function public.guard_readonly_viewer_write()',
      t.relname
    );
  end loop;
end;
$$;

commit;
