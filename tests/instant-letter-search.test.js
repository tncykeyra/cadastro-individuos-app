import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [main, migration] = await Promise.all([
  readFile(new URL('../src/main.js', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/20261128213000_people_alphabet_list_index.sql', import.meta.url), 'utf8')
]);

test('filtro por letra aceita cache persistente vencido e atualiza em segundo plano', () => {
  assert.match(main, /async function readCachedRecords\(key,\{allowStale=false\}=\{\}\)/);
  assert.match(main, /readCachedRecords\(cacheKey,\{allowStale:true\}\)/);
  assert.match(main, /writeCachedRecords\(cacheKey,data,state\.listTotal,7\*24\*60\*60\*1000\)/);
  assert.match(main, /void Promise\.all\(\[buildQuery\(page,entity==='vehicles'\),entity==='people'\?countExact\(\):Promise\.resolve\(null\)\]\)\.then\(async \(\[fresh,exact\]\)/);
});

test('a primeira exibição não aguarda a contagem exata da letra', () => {
  const start = main.indexOf('async function loadPagedActive(entity,orderColumn){');
  const end = main.indexOf('async function loadRelatedSearch', start);
  const source = main.slice(start, end);
  assert.match(source, /select\(columns,withCount&&entity==='vehicles'\?\{count:'exact'\}:undefined\)/);
  assert.ok(source.includes("const countPromise=entity==='people'?countExact():Promise.resolve(null)"));
  assert.ok(source.includes("let result=await buildQuery(page,entity==='vehicles')"));
  assert.match(source, /void countPromise\.then\(async exact/);
  assert.match(source, /return data;/);
  assert.match(source, /const pageCountFloor=rows=>page\*pageSize\+\(rows\?\.length\|\|0\)/);
  assert.match(source, /entity==='people'\?pageCountFloor\(rawData\):Number\(result\.count\?\?pageCountFloor\(rawData\)\)/);
  assert.match(source, /entity==='people'\?Number\(exact\?\.count\?\?pageCountFloor\(visible\)\):Number\(fresh\.count\?\?pageCountFloor\(visible\)\)/);
  assert.doesNotMatch(source, /await countPromise/);
});

test('a consulta e a contagem exata preservam o isolamento por cidade, letra e situação ativa', () => {
  const start = main.indexOf('async function loadPagedActive(entity,orderColumn){');
  const end = main.indexOf('async function loadRelatedSearch', start);
  const source = main.slice(start, end);
  assert.equal((source.match(/\.eq\('city_id',cityId\)/g) || []).length, 2);
  assert.equal((source.match(/\.is\('archived_at',null\)/g) || []).length, 2);
  assert.equal((source.match(/\.or\(/g) || []).length, 2);
  assert.match(source, /state\.session\?\.user\?\.id!==userId/);
  assert.match(source, /state\.activeCityId!==cityId/);
});

test('índice composto atende cidade ativa e ordenação alfabética', () => {
  assert.match(migration, /ON public\.people \(city_id, full_name, id\)/);
  assert.match(migration, /WHERE archived_at IS NULL/);
});

test('o toque inicia o pré-carregamento da letra antes do clique', async () => {
  const component = await readFile(new URL('../src/react/RecordsList.jsx', import.meta.url), 'utf8');
  assert.match(component, /onPointerDown=\{\(\) => onLetterPrefetch\?\.\(item\)\}/);
  assert.match(component, /onLetterPrefetch/);
  assert.match(main, /function prefetchAlphabetPage\(letter\)/);
  assert.match(main, /alphabetPagePrefetches\.set\(cacheKey,promise\)/);
  assert.match(main, /const prefetched=alphabetPagePrefetches\.get\(cacheKey\)/);
});
