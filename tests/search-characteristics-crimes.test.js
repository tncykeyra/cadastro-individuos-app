import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [main, migration] = await Promise.all([
  readFile(new URL('../src/main.js', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/20261222120000_search_people_characteristics.sql', import.meta.url), 'utf8')
]);

test('pesquisa paginada de indivíduos inclui características e crimes', () => {
  assert.match(migration, /coalesce\(p\.occurrence_notes,''\)/);
  assert.match(migration, /public\.search_normalize\(coalesce\(p\.characteristics,''\)\) LIKE '%' \|\| q\.term \|\| '%'/);
  assert.match(migration, /people_characteristics_active_trgm_idx/);
  assert.match(migration, /p\.city_id = target_city_id/);
  assert.match(migration, /p\.archived_at IS NULL/);
});

test('pesquisa offline e alterações pendentes consideram características e crimes', () => {
  assert.match(main, /merged\.occurrence_notes,merged\.characteristics/);
  assert.match(main, /record\.occurrence_notes,record\.occurrence_reference,record\.characteristics/);
  assert.match(main, /merged\.occurrence_notes,merged\.occurrence_reference,merged\.characteristics/);
});
