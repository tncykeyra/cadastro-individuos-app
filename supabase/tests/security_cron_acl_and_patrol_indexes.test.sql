begin;

do $$
begin
  if has_function_privilege('authenticated', 'public.purge_expired_operational_productivity_reports()', 'EXECUTE') then
    raise exception 'authenticated ainda pode executar a rotina de expurgo';
  end if;
  if not has_function_privilege('postgres', 'public.purge_expired_operational_productivity_reports()', 'EXECUTE') then
    raise exception 'postgres perdeu a permissão necessária ao cron';
  end if;
  if to_regclass('public.patrol_road_entries_city_id_idx') is null then
    raise exception 'índice city_id de patrol_road_entries ausente';
  end if;
  if to_regclass('public.patrol_sessions_city_id_idx') is null then
    raise exception 'índice city_id de patrol_sessions ausente';
  end if;
end;
$$;

rollback;
