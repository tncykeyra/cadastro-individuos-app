import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [main, offline, worker, pkg] = await Promise.all([
  readFile(new URL('../src/main.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/offline.js', import.meta.url), 'utf8'),
  readFile(new URL('../public/sw.js', import.meta.url), 'utf8'),
  readFile(new URL('../package.json', import.meta.url), 'utf8'),
]);

test('sincronização offline percorre todos os registros ativos da cidade em lotes', () => {
  assert.match(main, /async function syncCityOfflineSnapshot/);
  assert.match(main, /select\('\*',\{count:'planned'\}\)/);
  assert.match(main, /\.eq\('city_id',cityId\)\.is\('archived_at',null\)/);
  assert.match(main, /pageSize=100/);
  assert.match(main, /page:offline-snapshot:/);
  assert.match(main, /pruneCachedRecordSnapshots/);
});

test('snapshot completo substitui páginas antigas sem misturar cidades ou usuários', () => {
  assert.match(offline, /item\.user_id === userId && item\.city_id === cityId/);
  assert.match(offline, /snapshotPages\.length \? snapshotPages : allPages/);
  assert.match(offline, /export async function pruneCachedRecordSnapshots/);
});

test('fichas offline recuperam registros completos e associações de indivíduos e veículos', () => {
  assert.match(main, /detail-links:people:/);
  assert.match(main, /detail-links:vehicles:/);
  assert.match(main, /detail-relationships:people:/);
  assert.match(main, /getCachedRecordPages\(\{userId:state\.session\.user\.id,cityId:state\.activeCityId,table:'people'\}\)/);
  assert.match(main, /table:'vehicles'\}\)\)\.find\(record=>String\(record\.id\)===String\(id\)/);
});

test('referências de todas as fotos são armazenadas e as imagens são baixadas em Wi-Fi', () => {
  assert.match(main, /cacheCardPhotoRefs\(entity,records,\{replace:true\}\)/);
  assert.match(main, /record_photos/);
  assert.match(main, /person_photos/);
  assert.match(main, /vehicle_photos/);
  assert.match(main, /if\(isWifiForPhotoPrefetch\(\)&&photoPaths\.length\)/);
  assert.match(main, /cacheDisplayedPhoto\(path,url\)/);
  assert.match(main, /if\(!navigator\.onLine\)\{\s*const refs=await readCardPhotoRefs/);
});

test('estado da sincronização fica visível e pode ser retomado pelo operador', () => {
  assert.match(main, /const cityOfflineSyncRuns=new Map\(\),cityOfflineSyncProgress=new Map\(\)/);
  assert.match(main, /cityOfflineSyncProgress\.set\(runKey,progress\)/);
  assert.match(main, /function updateOfflineDataReadiness\(\)\{return\}/);
  assert.match(main, /function scheduleCityOfflineSnapshotSync\(force=false\)/);
  assert.match(main, /window\.addEventListener\('online',[\s\S]*?scheduleCityOfflineSnapshotSync\(\)/);
});

test('cache e registro do service worker são renovados para a nova versão', () => {
  assert.equal(JSON.parse(pkg).version, '2.53.12');
  assert.match(worker, /cadastro-app-shell-v227/);
  assert.match(main, /sw\.js\?v=180/);
});
