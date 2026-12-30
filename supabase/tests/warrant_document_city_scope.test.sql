begin;

do $$
declare
  v_policy_permissive text;
  v_policy_count integer;
begin
  select case when p.polpermissive then 'PERMISSIVE' else 'RESTRICTIVE' end
    into v_policy_permissive
  from pg_policy p
  join pg_class c on c.oid=p.polrelid
  join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public'
    and c.relname='arrest_warrant_documents'
    and p.polname='city_scope_guard';

  if v_policy_permissive is distinct from 'RESTRICTIVE' then
    raise exception 'city_scope_guard não é uma política RLS restritiva';
  end if;

  select count(*) into v_policy_count
  from pg_policies
  where schemaname='public'
    and tablename='arrest_warrant_documents'
    and cmd='SELECT'
    and permissive='PERMISSIVE'
    and 'authenticated'=any(roles);

  if v_policy_count <> 1 then
    raise exception 'esperada uma única política permissiva de SELECT para authenticated; encontradas %', v_policy_count;
  end if;
end;
$$;

rollback;
