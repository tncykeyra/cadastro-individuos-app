import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [worker, main, pkg] = await Promise.all([
  readFile(new URL('../public/sw.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/main.js', import.meta.url), 'utf8'),
  readFile(new URL('../package.json', import.meta.url), 'utf8')
]);

test('PWA usa um novo cache de shell para descartar os arquivos da versão anterior', () => {
  assert.match(worker, /cadastro-app-shell-v189/);
  assert.match(worker, /self\.skipWaiting\(\)/);
  assert.match(worker, /self\.clients\.claim\(\)/);
  assert.match(worker, /keys\.filter\(key=>key!==CACHE\)/);
});

test('clientes instalados solicitam a nova versão do service worker sem cache HTTP', () => {
  assert.match(main, /sw\.js\?v=149/);
  assert.match(main, /updateViaCache:'none'/);
  assert.match(main, /registration\.update\(\)/);
  assert.match(main, /setInterval\(\(\)=>\{if\(document\.visibilityState==='visible'\)/);
  assert.match(main, /navigator\.serviceWorker\.addEventListener\('controllerchange'/);
});

test('nova versão pública do aplicativo é identificada na interface', () => {
  assert.equal(JSON.parse(pkg).version, '2.52.52');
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
  assert.match(main, /else\{progress\.failed\+\+;complete=false\}/);
  assert.match(main, /progress\.cached\+progress\.failed<progress\.total/);
});
test('download de miniaturas retoma quando o aplicativo volta ao primeiro plano', () => {
  assert.match(main, /addEventListener\('focus',[^\n]*scheduleCityPhotoPrefetch/);
  assert.match(main, /visibilitychange',[^\n]*scheduleCityPhotoPrefetch/);
});

test('status Online/Offline também fica na faixa própria abaixo do cabeçalho', () => {
  assert.match(main, /getConnectionStatusRow\(\)\?\.append\(status\)/);
});
