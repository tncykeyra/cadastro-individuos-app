import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [main, migration, recordsList] = await Promise.all([
  readFile(new URL('../src/main.js', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/20261129120000_paginated_city_scoped_vehicle_search.sql', import.meta.url), 'utf8'),
  readFile(new URL('../src/react/RecordsList.jsx', import.meta.url), 'utf8'),
]);

test('pesquisa de veículos usa paginação no servidor e transmite cidade, deslocamento e tamanho da página', () => {
  assert.match(main, /search_vehicles_page/);
  assert.match(main, /target_city_id:cityId,result_offset:page\*pageSize,result_limit:pageSize/);
  assert.match(main, /state\.serverPaged=true;state\.listTotal=total/);
  assert.match(main, /total_count/);
  assert.match(main, /scope:'search:'\+normalizedQuery\+': '\+page/);
});

test('contagem de veículos é exata na listagem normal', () => {
  assert.match(main, /select\(columns,withCount\?\{count:entity==='vehicles'\?'exact':'planned'\}:undefined\)/);
  assert.match(main, /\.select\('id',\{count:'exact',head:true\}\)/);
});

test('função SQL pesquisa todos os veículos ativos da cidade e pagina sem limite artificial de 100', () => {
  assert.match(migration, /v\.city_id = target_city_id/);
  assert.match(migration, /v\.archived_at IS NULL/);
  assert.match(migration, /count\(\*\)::bigint AS total_count/);
  assert.match(migration, /OFFSET greatest\(coalesce\(result_offset, 0\), 0\)/);
  assert.match(migration, /LIMIT least\(greatest\(coalesce\(result_limit, 30\), 1\), 50\)/);
  assert.match(migration, /SECURITY INVOKER/);
  assert.match(migration, /p\.city_id = target_city_id/);
});

test('a interface mostra a contagem total e permite avançar enquanto houver páginas', () => {
  assert.match(recordsList, /Página \{page \+ 1\} de \{pages\}/);
  assert.match(recordsList, /disabled=\{page \+ 1 >= pages\}/);
  assert.match(recordsList, /onChange\(page \+ 1\)/);
});
