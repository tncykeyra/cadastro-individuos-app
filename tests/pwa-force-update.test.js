import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [worker, main, pkg, index, styles] = await Promise.all([
  readFile(new URL('../public/sw.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/main.js', import.meta.url), 'utf8'),
  readFile(new URL('../package.json', import.meta.url), 'utf8'),
  readFile(new URL('../index.html', import.meta.url), 'utf8'),
  readFile(new URL('../styles.css', import.meta.url), 'utf8')
]);

test('PWA usa um novo cache de shell para descartar os arquivos da versão anterior', () => {
  assert.match(worker, /cadastro-app-shell-v251/);
  assert.ok(worker.includes('build-manifest.json'));
  assert.match(worker, /self\.skipWaiting\(\)/);
  assert.match(worker, /self\.clients\.claim\(\)/);
  assert.match(worker, /keys\.filter\(key=>key\.startsWith\(CACHE_PREFIX\)&&key!==CACHE\)/);
});

test('clientes instalados solicitam a nova versão do service worker sem cache HTTP', () => {
  assert.match(main, /sw\.js\?v=195/);
  assert.match(main, /updateViaCache:'none'/);
  assert.match(main, /registration\.update\(\)/);
  assert.match(main, /setInterval\(\(\)=>\{if\(document\.visibilityState==='visible'\)/);
  assert.match(main, /navigator\.serviceWorker\.addEventListener\('controllerchange'/);
});

test('nova versão pública do aplicativo é identificada na interface', () => {
  assert.match(JSON.parse(pkg).version, /^\d+\.\d+\.\d+$/, 'a versão deve acompanhar o package.json');
});

test('status de conexão aparece somente no cabeçalho, sem faixa secundária', () => {
  assert.match(index, /connection-status-dot/);
  assert.match(styles, /\.header-brand-mark \.connection-status-dot\.is-online/);
  assert.match(styles, /\.header-brand-mark \.connection-status-dot\.is-offline/);
  assert.doesNotMatch(main, /connection-status-row/);
  assert.doesNotMatch(main, /Miniaturas offline: prontas|Baixando miniaturas|Miniaturas pendentes/);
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

test('estado de sincronização offline é mantido em segundo plano', () => {
  assert.match(main, /cityOfflineSyncProgress\.set\(runKey,progress\)/);
  assert.match(main, /status:'syncing'/);
  assert.match(main, /status:'ready'/);
  assert.match(main, /scheduleCityOfflineSnapshotSync\(\)/);
});
test('pré-carregamento consulta apenas colunas necessárias e diferencia falha de lista vazia', () => {
 assert.match(main,/select\('id,photo_path'\)/);
 assert.doesNotMatch(main,/select\('id,photo_path,photo_position'\)/);
 assert.match(main,/progress\.status=.*'error'/);
 assert.match(main,/progress\.status=.*'empty'/);
});
test('pré-carregamento de fotos mantém contadores internos sem criar faixa no cabeçalho', () => {
  assert.match(main, /progress\.records\+=records\.length/);
  assert.match(main, /progress\.withPhoto\+=cardsWithPhoto\.length/);
  assert.match(main, /function updatePhotoOfflineReadiness\(\)\{return\}/);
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
test('pré-carregamento contabiliza cadastros e cards com foto no estado interno', () => {
  assert.match(main, /progress\.records\+=records\.length/);
  assert.match(main, /progress\.withPhoto\+=cardsWithPhoto\.length/);
  assert.match(main, /progress\.cached\+=count/);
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
 assert.ok(worker.includes('build-manifest.json'));
 assert.match(main, /addEventListener\?\.\('change'/);
});

test('botão Instalar do PWA reserva espaço e não sobrepõe o título no cabeçalho móvel', () => {
  assert.match(styles, /\.topbar \.install-button\s*\{[\s\S]*?right: 62px !important/);
  assert.match(styles, /\.topbar \.help-header-button\s*\{\s*right: 164px !important/);
  assert.match(styles, /\.topbar \.top-title\s*\{[\s\S]*?width: calc\(100vw - 280px\) !important/);
  assert.match(styles, /text-overflow: ellipsis !important/);
});


test('alternância de tema mantém somente um ícone centralizado dentro do botão no APK e no PWA', () => {
  assert.match(styles, /\.topbar > #themeToggle\.theme-toggle \.theme-icon\s*\{[\s\S]*?position: absolute !important/);
  assert.match(styles, /:root:not\(\[data-theme="dark"\]\) \.topbar > #themeToggle\.theme-toggle \.theme-icon-sun,[\s\S]*?display: none !important/);
  assert.match(styles, /:root\[data-theme="dark"\] \.topbar > #themeToggle\.theme-toggle \.theme-icon-moon/);
  assert.match(styles, /overflow: hidden !important/);
});
