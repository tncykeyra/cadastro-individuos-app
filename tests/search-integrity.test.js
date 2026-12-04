import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const main = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
const migration = await readFile(new URL('../supabase/migrations/20261203120000_paginated_city_scoped_people_search.sql', import.meta.url), 'utf8');

test('pesquisa paginada de indivíduos não usa fallback legado limitado e sem cidade', () => {
  const start = main.indexOf("const pagedSearch=await state.client.rpc('search_people_page'");
  assert.ok(start >= 0, 'RPC paginada deve ser a consulta principal');
  const end = main.indexOf("const rpc=entity==='people'?'search_people_list':'search_vehicles_list'", start);
  const section = main.slice(start, end);
  assert.match(section, /target_city_id:cityId/);
  assert.match(section, /result_offset:page\*pageSize/);
  assert.match(section, /SEARCH_PAGINATION_UNAVAILABLE/);
  assert.doesNotMatch(section, /rpc\('search_people_list'/);
});

test('falha da RPC paginada não é convertida em lista parcial', () => {
  assert.match(main, /A pesquisa paginada de indivíduos está indisponível no banco de dados/);
  assert.match(main, /Os resultados não foram exibidos para evitar uma lista incompleta ou de outra cidade/);
  assert.match(main, /unavailable\.code='SEARCH_PAGINATION_UNAVAILABLE'/);
});

test('SQL da pesquisa mantém cidade obrigatória, registros ativos, contagem e paginação estável', () => {
  assert.match(migration, /p\.city_id = target_city_id/);
  assert.match(migration, /p\.archived_at IS NULL/);
  assert.match(migration, /count\(\*\)::bigint AS total_count/);
  assert.match(migration, /ORDER BY d\.match_priority,d\.full_name,d\.id/);
  assert.match(migration, /OFFSET greatest\(coalesce\(result_offset,0\),0\)/);
  assert.match(migration, /LIMIT least\(greatest\(coalesce\(result_limit,30\),1\),50\)/);
  assert.match(migration, /SECURITY INVOKER/);
});


test('listagem de indivíduos utiliza contagem exata, não estimativa planejada', () => {
  const start = main.indexOf('async function loadPagedActive');
  const end = main.indexOf('async function loadRelatedSearch', start);
  const section = main.slice(start, end);
  assert.match(section, /select\(columns,withCount&&entity==='vehicles'\?\{count:'exact'\}:undefined\)/);
  assert.doesNotMatch(section, /count:'planned'/);
  assert.match(section, /state\.listTotal=entity==='people'\?Number\(exact\?\.count\?\?pageCountFloor\(visible\)\):Number\(fresh\.count\?\?pageCountFloor\(visible\)\)/);
  assert.match(section, /const estimatedCount=entity==='people'\?pageCountFloor\(rawData\):Number\(result\.count\?\?pageCountFloor\(rawData\)\)/);
});
