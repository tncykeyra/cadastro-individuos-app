import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');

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
  assert.match(source, /updateProgress\('Abrindo compartilhamento…'\)/);
});
