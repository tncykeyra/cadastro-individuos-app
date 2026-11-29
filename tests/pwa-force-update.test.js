import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [worker, main, pkg] = await Promise.all([
  readFile(new URL('../public/sw.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/main.js', import.meta.url), 'utf8'),
  readFile(new URL('../package.json', import.meta.url), 'utf8')
]);

test('PWA usa um novo cache de shell para descartar os arquivos da versão anterior', () => {
  assert.match(worker, /cadastro-app-shell-v194/);
  assert.ok(worker.includes('build-manifest.json'));
  assert.match(worker, /self\.skipWaiting\(\)/);
  assert.match(worker, /self\.clients\.claim\(\)/);
  assert.match(worker, /keys\.filter\(key=>key!==CACHE\)/);
});

test('clientes instalados solicitam a nova versão do service worker sem cache HTTP', () => {
  assert.match(main, /sw\.js\?v=155/);
  assert.match(main, /updateViaCache:'none'/);
  assert.match(main, /registration\.update\(\)/);
  assert.match(main, /setInterval\(\(\)=>\{if\(document\.visibilityState==='visible'\)/);
  assert.match(main, /navigator\.serviceWorker\.addEventListener\('controllerchange'/);
});

test('nova versão pública do aplicativo é identificada na interface', () => {
  assert.equal(JSON.parse(pkg).version, '2.52.57');
});

test('indicadores de conexão e fotos offline usam uma faixa própria e legível', () => {
  assert.match(main, /connectionStatusRow/);
  assert.match(main, /connection-status-row/);
  assert.match(main, /Miniaturas offline: prontas/);
  assert.match(main, /Baixando miniaturas/);
  assert.match(main, /Miniaturas pendentes/);
});
test('pré-carregamento não declara pronto quando uma capa não tem URL disponível', () => {
  assert.match(main, /record\.prefetchCover/);
  assert.match(main, /else if\(Number\(record\.photo_count\|\|0\)>0\)/);
  assert.match(main, /progress\.cached\+progress\.failed<progress\.total/);
});
test('download de miniaturas retoma quando o aplicativo volta ao primeiro plano', () => {
  assert.match(main, /addEventListener\('focus',[^\n]*scheduleCityPhotoPrefetch/);
  assert.match(main, /visibilitychange',[^\n]*scheduleCityPhotoPrefetch/);
});

test('status Online/Offline também fica na faixa própria abaixo do cabeçalho', () => {
  assert.match(main, /getConnectionStatusRow\(\)\?\.append\(status\)/);
});

test('pré-carregamento consulta apenas colunas necessárias e diferencia falha de lista vazia', () => {
 assert.match(main,/select\('id,photo_path'\)/);
 assert.doesNotMatch(main,/select\('id,photo_path,photo_position'\)/);
 assert.match(main,/progress\.status=.*'error'/);
 assert.match(main,/progress\.status=.*'empty'/);
});
test('indicador mostra localização e oferece nova tentativa', () => {
 assert.match(main,/Localizando fotos offline/);
 assert.match(main,/offlinePhotoRetry/);
});
test('miniaturas de Drive podem ser baixadas pelo endpoint autenticado', () => {
 assert.match(main,/DRIVE_FUNCTION_URL\+'\/photo\?id='/);
});

test('pré-carregamento contabiliza cada card com foto, mesmo quando vários cards compartilham o mesmo arquivo', () => {
 assert.match(main,/progress\.total\+=cardsWithPhoto\.length/);
 assert.match(main,/group\.cardCount\+\+/);
 assert.match(main,/progress\.cached\+=count/);
});
test('download offline gera URL assinada quando o caminho existe, mas não há URL pronta', () => {
 assert.match(main,/createSignedUrl\(source,3600\)/);
 assert.match(main,/async function cacheCityCardThumbnail\(path,url=''\)/);
});
test('indicador informa cadastros examinados e quantidade de cards com foto', () => {
 assert.match(main,/cadastros verificados/);
 assert.match(main,/cards com foto/);
});

test('cards reidratam as fotos pelo IndexedDB quando a conexão cai', async () => {
 const list = await readFile(new URL('../src/react/RecordsList.jsx', import.meta.url), 'utf8');
 assert.match(list, /window\.addEventListener\('offline', updateConnection\)/);
 assert.match(list, /isOnline && record\.photosLoaded === true/);
 assert.match(main, /navigator\.onLine&&record\.photosLoaded===true/);
});

test('download automático de miniaturas ocorre somente em Wi-Fi', async () => {
 assert.match(main, /function isWifiForPhotoPrefetch\(\)/);
 assert.doesNotMatch(main, /async function isWifiForPhotoPrefetch/);
 assert.match(main, /connection\?\.type\|\|''\)\.toLowerCase\(\)==='wifi'/);
 assert.match(main, /if\(!isWifiForPhotoPrefetch\(\)\)return false/);
 assert.match(main, /Miniaturas aguardando Wi-Fi/);
 assert.ok(worker.includes('build-manifest.json'));
 assert.match(main, /addEventListener\?\.\('change'/);
});
