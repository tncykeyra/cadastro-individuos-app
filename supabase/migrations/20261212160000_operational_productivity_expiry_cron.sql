begin;

create or replace function public.purge_expired_operational_productivity_reports()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare removed_count integer;
begin
  delete from public.operational_productivity_reports where expires_at <= now();
  get diagnostics removed_count = row_count;
  return removed_count;
end;
$$;

revoke all on function public.purge_expired_operational_productivity_reports() from public, anon;
grant execute on function public.purge_expired_operational_productivity_reports() to authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid)
      from cron.job
      where jobname = 'purge-operational-productivity-reports';
    perform cron.schedule(
      'purge-operational-productivity-reports',
      '*/15 * * * *',
      'select public.purge_expired_operational_productivity_reports();'
    );
  end if;
end
$$;

commit;
