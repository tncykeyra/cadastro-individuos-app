begin;

-- Remove somente o vínculo de operador da cidade ativa.
-- O perfil de administrador local e vínculos de outras cidades são preservados.
create or replace function public.admin_remove_city_operator(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_city_id uuid;
  v_role text;
begin
  if (select auth.uid()) is null
     or not public.is_admin()
     or public.is_master_admin() then
    raise exception 'Somente o administrador local pode remover operadores da própria cidade.'
      using errcode = '42501';
  end if;

  v_city_id := public.current_city_id();
  if v_city_id is null or not public.can_manage_city(v_city_id) then
    raise exception 'Não foi possível confirmar a cidade administrada.'
      using errcode = '42501';
  end if;

  if p_user_id is null or p_user_id = (select auth.uid()) then
    raise exception 'Não é permitido remover o próprio acesso.'
      using errcode = '42501';
  end if;

  select m.role
    into v_role
  from public.city_memberships m
  where m.user_id = p_user_id
    and m.city_id = v_city_id
    and m.is_master = false
  for update;

  if not found then
    raise exception 'O usuário não possui vínculo ativo nesta cidade.'
      using errcode = 'P0002';
  end if;

  if v_role = 'admin' then
    raise exception 'O administrador local não pode remover outro administrador.'
      using errcode = '42501';
  end if;

  if v_role <> 'operator' then
    raise exception 'Somente vínculos de operador podem ser removidos pelo administrador local.'
      using errcode = '42501';
  end if;

  delete from public.city_memberships m
  where m.user_id = p_user_id
    and m.city_id = v_city_id
    and m.role = 'operator'
    and m.is_master = false;

  if not found then
    raise exception 'O vínculo do operador não foi removido.'
      using errcode = 'P0002';
  end if;
end;
$function$;

alter function public.admin_remove_city_operator(uuid) owner to postgres;
revoke all on function public.admin_remove_city_operator(uuid) from public, anon;
grant execute on function public.admin_remove_city_operator(uuid) to authenticated;

commit;
