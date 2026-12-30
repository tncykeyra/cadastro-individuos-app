import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(new URL('../supabase/migrations/20261230170000_harden_cron_acl_and_patrol_city_indexes.sql', import.meta.url), 'utf8');
const cronMigration = await readFile(new URL('../supabase/migrations/20261212160000_operational_productivity_expiry_cron.sql', import.meta.url), 'utf8');

test('rotina de expurgo é executada pelo cron como postgres e não fica exposta a authenticated', () => {
  assert.match(cronMigration, /cron\.schedule\([\s\S]*'purge-operational-productivity-reports'[\s\S]*'select public\.purge_expired_operational_productivity_reports\(\);'/);
  assert.match(migration, /revoke execute on function public\.purge_expired_operational_productivity_reports\(\) from authenticated/i);
});

test('índices de cidade do patrulhamento são criados sem alterar RLS ou dados', () => {
  assert.match(migration, /create index if not exists patrol_road_entries_city_id_idx[\s\S]*on public\.patrol_road_entries\(city_id\)/i);
  assert.match(migration, /create index if not exists patrol_sessions_city_id_idx[\s\S]*on public\.patrol_sessions\(city_id\)/i);
  assert.doesNotMatch(migration, /drop policy|create policy|delete from|truncate|latitude|longitude|reference_latitude|reference_longitude/i);
});


test('documentos de mandados exigem escopo de cidade como política RLS restritiva', async () => {
  const migration = await readFile(new URL('../supabase/migrations/20261230180000_restrict_warrant_document_city_scope.sql', import.meta.url), 'utf8');
  assert.match(migration, /as restrictive for all to authenticated/i);
  assert.match(migration, /using \(public\.can_access_city\(city_id\)\)/i);
  assert.match(migration, /with check \(public\.can_access_city\(city_id\)\)/i);
  assert.match(migration, /public\.is_admin\(\)[\s\S]*public\.can_use_app\(\)/i);
});
