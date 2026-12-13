import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(new URL('../supabase/migrations/20261213150000_prioritize_given_name_prefix_people_search.sql', import.meta.url), 'utf8');

test('pesquisa global prioriza Marcos como primeiro nome antes de Marcos como sobrenome', () => {
  assert.match(
    migration,
    /WHEN public\.search_normalize\(coalesce\(p\.full_name,''\)\) LIKE q\.term \|\| '%' THEN 1[\s\S]*?WHEN public\.search_normalize\(coalesce\(p\.full_name,''\)\) LIKE '%' \|\| q\.term \|\| '%' THEN 2/
  );
});

test('mantém ordem alfabética dentro dos grupos de prioridade', () => {
  assert.match(migration, /ORDER BY d\.match_priority,d\.full_name,d\.id/);
  assert.match(migration, /OFFSET greatest\(coalesce\(result_offset,0\),0\)/);
  assert.match(migration, /LIMIT least\(greatest\(coalesce\(result_limit,30\),1\),50\)/);
});

test('prioridade de nome próprio não remove apelidos, anotações, endereços ou vínculos', () => {
  for (const field of ['p.alias','p.notes','p.occurrence_notes','p.occurrence_reference','p.address_primary','p.address_secondary','p.registration','p.cpf_digits']) {
    assert.ok(migration.includes(field), 'campo de pesquisa ausente: ' + field);
  }
  assert.match(migration, /relationship_matches AS/);
  assert.match(migration, /SECURITY INVOKER/);
  assert.match(migration, /p\.city_id = target_city_id/);
});
