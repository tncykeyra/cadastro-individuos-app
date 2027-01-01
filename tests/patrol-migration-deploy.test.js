import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('workflow do Supabase aplica a migration de deduplicação da fila de patrulhamento', async () => {
  const workflow = await readFile(new URL('../.github/workflows/deploy-supabase-migrations.yml', import.meta.url), 'utf8');
  const migration = 'supabase/migrations/20261230150000_patrol_background_event_dedup.sql';
  assert.ok(workflow.includes(migration), 'a migration que cria a chave única usada no upsert deve ser aplicada no deploy');
  assert.ok(workflow.indexOf(migration) > workflow.indexOf('20261230130000_patrol_reference_text_update_policy.sql'), 'a deduplicação deve ser aplicada após a coluna e a política de referência');
});

test('versão do pacote corresponde à próxima entrega de auditoria e migrations entram no deploy', async () => {
  const workflow = await readFile(new URL('../.github/workflows/deploy-supabase-migrations.yml', import.meta.url), 'utf8');
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(pkg.version, '2.54.77');
  assert.ok(workflow.includes('20261230170000_harden_cron_acl_and_patrol_city_indexes.sql'));
  assert.ok(workflow.includes('20261230180000_restrict_warrant_document_city_scope.sql'));
  const dedupMigration = await readFile(new URL('../supabase/migrations/20261230150000_patrol_background_event_dedup.sql', import.meta.url), 'utf8');
  assert.ok(dedupMigration.indexOf('drop policy if exists patrol_road_entries_insert_own_session') < dedupMigration.indexOf('create policy patrol_road_entries_insert_own_session'), 'a política precisa ser recriada de forma idempotente');
});
