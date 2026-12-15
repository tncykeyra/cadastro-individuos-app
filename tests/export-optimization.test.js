import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [main, pkg] = await Promise.all([
  readFile(new URL('../src/main.js', import.meta.url), 'utf8'),
  readFile(new URL('../package.json', import.meta.url), 'utf8'),
]);

test('exportação reutiliza miniaturas locais do IndexedDB antes de baixar a foto original', () => {
  assert.match(main, /function exportImageData\(url,cachedBlob=null\)/);
  assert.match(main, /readCachedPhoto\(cacheKey,'card_thumbnails'\)/);
  assert.match(main, /exportImageData\(urls\.get\(path\),cachedThumbnail\)/);
  assert.match(main, /if\(!blob\|\|!blob\.size\|\|!String\(blob\.type\|\|'\'\)\.startsWith\('image\/'\)\)/);
  assert.match(main, /if\(!url\)throw new Error\('Uma foto vinculada não possui miniatura em cache/);
});

test('exportação mantém concorrência limitada e indicador de progresso do cache', () => {
  assert.match(main, /photoOffset\+=8/);
  assert.match(main, /cachedThumbnailCount/);
  assert.match(main, /Preparando fotos .* em cache/);
});

test('versão do aplicativo é incrementada para gerar atualização PWA e APK', () => {
  assert.equal(JSON.parse(pkg).version, '2.54.12');
});

test('exportação exibe barra visual com percentual e progresso indeterminado nas etapas sem total conhecido', () => {
  assert.match(main, /data-export-progress-bar/);
  assert.match(main, /role="progressbar"/);
  assert.match(main, /setExportProgress\(button,text,percent=null\)/);
  assert.match(main, /Montando linhas da planilha/);\n  assert.match(main, /rows\.length/);
  assert.match(main, /photoOffset\+batch\.length\)\/uniquePhotoItems\.length/);
});
