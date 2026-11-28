import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(new URL('../supabase/migrations/20261128200000_people_search_priority_and_associations.sql', import.meta.url), 'utf8');

test('pesquisa de indivíduos respeita a prioridade solicitada', () => {
  const priorities = [
    /WHEN public\.search_normalize\(coalesce\(p\.full_name,''\)\).*?THEN 1/,
    /WHEN public\.search_normalize\(coalesce\(p\.alias,''\)\).*?THEN 2/,
    /coalesce\(p\.notes,''\)[\s\S]*coalesce\(p\.occurrence_notes,''\)[\s\S]*coalesce\(p\.occurrence_reference,''\)[\s\S]*THEN 3/,
    /coalesce\(p\.address_primary,''\)[\s\S]*coalesce\(p\.address_secondary,''\)[\s\S]*coalesce\(p\.additional_addresses::text,''\)[\s\S]*THEN 4/,
    /FROM public\.person_relationships rel[\s\S]*associated\.full_name[\s\S]*THEN 5/
  ];
  let lastIndex = -1;
  for (const pattern of priorities) {
    const match = migration.match(pattern);
    assert.ok(match, 'prioridade ausente: ' + pattern);
    const index = migration.indexOf(match[0]);
    assert.ok(index > lastIndex, 'a ordem de prioridade deve ser preservada');
    lastIndex = index;
  }
  assert.match(migration, /ORDER BY matches\.match_priority, matches\.full_name/);
});

test('busca por pessoas associadas considera somente vínculos ativos da mesma cidade', () => {
  assert.match(migration, /rel\.active = true/);
  assert.match(migration, /rel\.city_id = p\.city_id/);
  assert.match(migration, /associated\.city_id = p\.city_id/);
  assert.match(migration, /associated\.archived_at IS NULL/);
  assert.match(migration, /rel\.person_a_id = p\.id OR rel\.person_b_id = p\.id/);
});

test('RPC mantém contrato de retorno e busca documental existente', () => {
  assert.match(migration, /RETURNS TABLE\(id uuid, full_name text, cpf_digits text, rg text, photo_path text\)/);
  assert.match(migration, /coalesce\(p\.rg,''\)/);
  assert.match(migration, /coalesce\(p\.registration,''\)/);
  assert.match(migration, /coalesce\(p\.cpf_digits,''\) LIKE '%' \|\| q\.digits \|\| '%'/);
  assert.match(migration, /p\.archived_at IS NULL/);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.search_people_list/);
});
