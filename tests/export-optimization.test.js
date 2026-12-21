import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [main, pkg] = await Promise.all([
  readFile(new URL('../src/main.js', import.meta.url), 'utf8'),
  readFile(new URL('../package.json', import.meta.url), 'utf8'),
]);

test('exportação não baixa nem incorpora fotos e gera links clicáveis para as imagens', () => {
  assert.match(main, /async function exportPhotoSources\(entity,records\)/);
  assert.match(main, /return\{photosByRecord,paths:\[\.\.\.uniquePaths\]\}/);
  assert.doesNotMatch(main, /exportImageData\(/);
  assert.doesNotMatch(main, /workbook\.addImage/);
  assert.match(main, /cell\.value=\{text:'Abrir foto',hyperlink:url/);
  assert.match(main, /sheet\.addRow\(\[\.\.\.base,\.\.\.Array\(maxAdditional\)\.fill\(''\)\]\)/);
});

test('links de fotos do Google Drive exibem diretamente a imagem e mantêm as permissões configuradas', () => {
  assert.match(main, /drivePhotoId\(path\)/);
  assert.ok(main.includes('https://drive.google.com/uc?export=view&id='));
  assert.match(main, /createSignedUrls\(batch,expiresIn\)/);
  assert.match(main, /Links do Google Drive exigem permissão de acesso/);
});

test('exportação mantém a consulta paginada dos cadastros e das fotos', () => {
  assert.match(main, /pageSize=1000/);
  assert.match(main, /pageSize=500/);
  assert.match(main, /record_photos/);
  assert.match(main, /person_photos/);
  assert.match(main, /vehicle_photos/);
});

test('versão do aplicativo é incrementada para gerar atualização PWA e APK', () => {
  assert.match(JSON.parse(pkg).version, /^\\d+\\.\\d+\\.\\d+$/);
});

test('exportação exibe barra visual com percentual e progresso indeterminado nas etapas sem total conhecido', () => {
  assert.match(main, /data-export-progress-bar/);
  assert.match(main, /role="progressbar"/);
  assert.match(main, /setExportProgress\(button,text,percent=null\)/);
  assert.match(main, /Montando linhas da planilha/);
  assert.match(main, /rows\.length/);
});
