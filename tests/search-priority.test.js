import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(new URL('../supabase/migrations/20261128193000_prioritize_people_search_name_alias_address.sql', import.meta.url), 'utf8');

test('pesquisa de indivíduos prioriza nome, apelido e endereço', () => {
  assert.match(migration, /WHEN public\.search_normalize\(coalesce\(p\.full_name,''\)\).*THEN 1/);
  assert.match(migration, /WHEN public\.search_normalize\(coalesce\(p\.alias,''\)\).*THEN 2/);
  assert.match(migration, /coalesce\(p\.address_primary,''\)[\s\S]*coalesce\(p\.address_secondary,''\)[\s\S]*coalesce\(p\.additional_addresses::text,''\)/);
  assert.match(migration, /ORDER BY matches\.match_priority,matches\.full_name/);
  assert.match(migration, /people_search_name_alias_address_trgm_idx/);
});
