begin;

do $activate_malquatt$
declare
  v_user_id uuid;
  v_email text := 'malquatt@gmail.com';
  v_agudos uuid;
  v_lencois uuid;
begin
  select id into v_user_id
  from public.profiles
  where lower(btrim(email)) = v_email
  for update;

  if v_user_id is null then
    -- Esta migração operacional só se aplica ao ambiente que possui a conta.
    -- Em bancos locais/de teste, a conta pode não existir; nesse caso, não há
    -- alteração a executar e a aplicação das demais migrações deve continuar.
    raise notice 'Conta operacional não encontrada em profiles; etapa específica ignorada.';
    return;
  end if;

  if exists (select 1 from auth.users where id = v_user_id and deleted_at is not null) then
    raise exception 'A conta malquatt@gmail.com está excluída no Auth e não pode ser reativada por esta rotina.';
  end if;

  if not exists (select 1 from auth.users where id = v_user_id) then
    raise exception 'O perfil existe, mas a conta correspondente não existe no Auth.';
  end if;

  select id into v_agudos from public.cities
  where lower(btrim(name)) = 'agudos' and active
  limit 1;

  select id into v_lencois from public.cities
  where lower(btrim(name)) = 'lençóis paulista' and active
  limit 1;

  if v_agudos is null or v_lencois is null then
    raise exception 'Agudos ou Lençóis Paulista não está cadastrada e ativa. Nenhuma alteração foi aplicada.';
  end if;

  -- Reativa a conta e define o perfil base necessário para administrar uma cidade.
  update public.profiles
  set role = 'admin'::public.app_role,
      active_city_id = v_agudos,
      updated_at = now()
  where id = v_user_id;

  -- Remove eventual bloqueio administrativo do Auth, sem alterar senha ou identidade.
  update auth.users
  set banned_until = null
  where id = v_user_id;

  -- Substitui os vínculos locais para refletir exatamente as duas funções solicitadas.
  delete from public.city_memberships
  where user_id = v_user_id and is_master = false
    and city_id not in (v_agudos, v_lencois);

  insert into public.city_memberships(user_id, city_id, role, is_master, created_by)
  values
    (v_user_id, v_agudos, 'admin', false, null),
    (v_user_id, v_lencois, 'operator', false, null)
  on conflict (user_id, city_id) do update
    set role = excluded.role, is_master = false;

  -- Mantém a lista de autorização e os papéis específicos por cidade alinhados.
  insert into public.authorized_emails(email, role, city_id, city_ids, city_roles)
  values (
    v_email,
    'admin',
    v_agudos,
    array[v_agudos, v_lencois],
    jsonb_build_array(
      jsonb_build_object('city_id', v_agudos, 'role', 'admin'),
      jsonb_build_object('city_id', v_lencois, 'role', 'operator')
    )
  )
  on conflict (email) do update
    set role = excluded.role,
        city_id = excluded.city_id,
        city_ids = excluded.city_ids,
        city_roles = excluded.city_roles;

  insert into public.authorized_email_city_audit(email, city_id, role, created_at, updated_at)
  values
    (v_email, v_agudos, 'admin', now(), now()),
    (v_email, v_lencois, 'operator', now(), now())
  on conflict (email, city_id) do update
    set role = excluded.role, updated_at = now();

  if not exists (
    select 1 from public.city_memberships
    where user_id = v_user_id and city_id = v_agudos and role = 'admin' and not is_master
  ) or not exists (
    select 1 from public.city_memberships
    where user_id = v_user_id and city_id = v_lencois and role = 'operator' and not is_master
  ) then
    raise exception 'Não foi possível confirmar os dois vínculos de cidade.';
  end if;
end;
$activate_malquatt$;

commit;
