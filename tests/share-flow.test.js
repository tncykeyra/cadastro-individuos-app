import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
const detail = await readFile(new URL('../src/react/PersonDetail.jsx', import.meta.url), 'utf8');

test('compartilhamento nativo envia o PDF salvo no cache ao seletor do dispositivo', () => {
  assert.match(source, /Filesystem\.writeFile\([\s\S]*?directory:Directory\.Cache/);
  assert.match(source, /Share\.share\(\{title,text,files:\[saved\.uri\],dialogTitle:'Compartilhar PDF'\}\)/);
});

test('PWA usa o compartilhamento nativo do navegador com o arquivo PDF', () => {
  assert.match(source, /navigator\.share&&navigator\.canShare\?\.\(\{files:\[file\]\}\)/);
  assert.match(source, /navigator\.share\(\{files:\[file\],title,text:/);
});

test('ação de compartilhar bloqueia acionamentos duplicados e informa o progresso', () => {
  assert.match(source, /if\(button\.dataset\.shareBusy==='true'\)return/);
  assert.match(source, /updateProgress\('Preparando…'\)/);
  assert.match(source, /generateRecordPdf\(entity,id,updateProgress\)/);
  assert.match(source, /onProgress\('Abrindo compartilhamento…'\)/);
});

test('botão da ficha individual usa o controlador único de compartilhamento', () => {
  assert.match(detail, /data-record-pdf=\{['\"]people:/);
  assert.doesNotMatch(detail, /onClick=\{sharePerson\}/);
  assert.match(source, /await openPdfShareDialog\(new Blob\(\[bytes\]/);
});
