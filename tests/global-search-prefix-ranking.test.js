import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const sql = await readFile(new URL('../supabase/migrations/20261213160000_global_search_prefix_ranking.sql', import.meta.url), 'utf8');

test('prioriza primeiro nome antes de sobrenome e correspondências parciais', () => {
  assert.match(sql, /full_name,''\)\) LIKE q\.term \|\| '%' THEN 1[\s\S]*?LIKE '% ' \|\| q\.term \|\| '%' THEN 2[\s\S]*?LIKE '%' \|\| q\.term \|\| '%' THEN 3/);
  assert.match(sql, /occurrence_notes[\s\S]*?THEN 5/);
});

test('prioriza marca de veículo iniciada pelo termo e preserva ordenação alfabética', () => {
  assert.match(sql, /coalesce\(v\.make,''\)\) LIKE q\.term \|\| '%' THEN 1/);
  assert.match(sql, /ORDER BY m\.match_priority,public\.search_normalize\(coalesce\(m\.make,''\)\)/);
  assert.match(sql, /coalesce\(v\.notes,''\)[\s\S]*?THEN 8/);
});

test('preserva escopo da cidade, registros ativos, paginação e vínculos', () => {
  for (const fragment of ['SECURITY INVOKER','v.city_id=target_city_id','p.city_id=target_city_id','v.archived_at IS NULL','p.archived_at IS NULL','person_vehicle_links','result_offset','result_limit','search_people_page','search_vehicles_page']) {
    assert.ok(sql.includes(fragment), 'trecho ausente: '+fragment);
  }
});
