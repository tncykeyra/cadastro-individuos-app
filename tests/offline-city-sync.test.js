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
  assert.match(main, /select\('\*'\)\.eq\('city_id',cityId\)\.is\('archived_at',null\)\.order\('id'\)\.limit\(pageSize\)/);
  assert.match(main, /select\('id',\{count:'exact',head:true\}\)/);
  assert.match(main, /downloadedCount!==expected\|\|downloadedCount!==totalCount/);
  assert.match(main, /\.eq\('city_id',cityId\)\.is\('archived_at',null\)/);
  assert.match(main, /pageSize=100/);
  assert.match(main, /let lastId=null,pageIndex=0,entityComplete=true,totalCount=0,downloadedCount=0/);
  assert.match(main, /scope:'page:offline-snapshot:'\+generation\+'\:'\+pageIndex/);
  assert.match(main, /downloadedCount\+=records\.length;pageIndex\+\+/);
  assert.match(main, /phaseStartedAt=Date\.now\(\)/);
  assert.match(main, /startedAt:Date\.now\(\)/);
  assert.doesNotMatch(main, /scope:'page:offline-snapshot:'\+generation\+'\:'\+offset/);
  assert.match(main, /query=query\.gt\('id',lastId\)/);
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
  assert.match(main, /from\('person_relationships'\)[\s\S]*?\.eq\('city_id',cityId\)/);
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

test('download integral é opt-in, isolado por usuário/cidade e só inicia em Wi-Fi confirmado', () => {
  assert.match(main, /const cityOfflineSyncRuns=new Map\(\),cityOfflineSyncProgress=new Map\(\)/);
  assert.match(main, /function cityOfflinePreferenceKey\(userId=state\.session\?\.user\?\.id,cityId=state\.activeCityId\)/);
  assert.match(main, /localStorage\.getItem\(key\)==='enabled'/);
  assert.match(main, /function enableCityOfflineDownload\(\)/);
  assert.match(main, /function disableCityOfflineDownload\(\)/);
  assert.match(main, /function updateOfflineDataReadiness\(\)\{[\s\S]*?app:offline-download-progress/);
  assert.match(main, /if\(!isCityOfflineDownloadEnabled\(\)\|\|!isWifiForPhotoPrefetch\(\)\|\|!userId\|\|!cityId\|\|!state\.client\)return/);
  assert.match(main, /while\(isCityOfflineDownloadEnabled\(\)&&isWifiForPhotoPrefetch\(\)/);
  assert.match(main, /function scheduleCityOfflineSnapshotSync\(force=false\)/);
  assert.match(main, /window\.addEventListener\('online',[\s\S]*?scheduleCityOfflineSnapshotSync\(\)/);
  assert.match(main, /Network\.getStatus\(\)/);
  assert.match(main, /nativeNetworkType==='wifi'/);
  assert.match(main, /function scheduleCityPhotoPrefetch\(\)\{\s*if\(!isCityOfflineDownloadEnabled\(\)/);
  assert.match(main, /function prefetchCityCardThumbnails\(\)[\s\S]*?if\(!isCityOfflineDownloadEnabled\(\)/);
  assert.ok(JSON.parse(pkg).dependencies['@capacitor/network']);
});

test('painel apresenta controle e progresso para baixar os dados offline', async () => {
  const dashboard = await readFile(new URL('../src/react/CityDashboard.jsx', import.meta.url), 'utf8');
  assert.match(dashboard, /Dados no dispositivo/);
  assert.equal((dashboard.match(/city-react-offline-panel/g)||[]).length, 1, 'o painel de dados offline deve aparecer apenas uma vez');
  assert.match(dashboard, /Baixar para uso offline/);
  assert.match(dashboard, /Atualizar dados offline/);
  assert.match(dashboard, /app:offline-download-progress/);
  assert.match(dashboard, /Tempo decorrido:/);
  assert.match(dashboard, /Tempo estimado restante:/);
  assert.match(dashboard, /registros\/s/);
  assert.match(dashboard, /onDisableOfflineDownload/);
});

test('cache e registro do service worker são renovados para a nova versão', () => {
  assert.match(JSON.parse(pkg).version, /^\d+\.\d+\.\d+$/, 'a versão deve acompanhar o package.json');
  assert.match(worker, /cadastro-app-shell-v250/);
  assert.match(main, /sw\.js\?v=195/);
});
