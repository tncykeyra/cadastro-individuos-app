import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const history = await readFile(new URL('../src/patrol-history.js', import.meta.url), 'utf8');
const map = await readFile(new URL('../src/master-live-patrol-map.js', import.meta.url), 'utf8');

test('registro de patrulhamento verifica a rua a cada cinco segundos', () => {
  assert.match(history, /RECORD_INTERVAL_MS=5000/);
  assert.match(history, /setInterval\(\(\)=>void record\(\),RECORD_INTERVAL_MS\)/);
  assert.match(history, /await record\(\)/);
  assert.match(history, /let recorderTimer=null/);
});

test('pausar interrompe o temporizador e retomar reinicia a gravação', () => {
  assert.match(history, /if\(paused\)\{void setPatrolLocationRecording\(false\);if\(recorderTimer\)\{clearInterval\(recorderTimer\)/);
  assert.match(history, /if\(!recorderTimer\)recorderTimer=setInterval\(\(\)=>void record\(\),RECORD_INTERVAL_MS\)/);
});

test('turno encerra automaticamente ao completar 12 horas', () => {
  assert.match(history, /MAX_SHIFT_MS=12\*60\*60\*1000/);
  assert.match(history, /finishShift\(true\)/);
});

test('fonte do nome da via é a rua apresentada no mapa, não a coordenada do GPS', () => {
  assert.match(map, /getPatrolStreetSnapshot/);
  assert.match(map, /cadastro-current-street-change/);
  assert.match(history, /hasPatrolStreetChanged/);
  assert.doesNotMatch(history,/latitude|longitude|reference_latitude|reference_longitude/);
});

test('sincronização de eventos antigos não bloqueia a gravação da via atual',()=>{
 const record=history.slice(history.indexOf(' async function record(){'),history.indexOf(' async function startShift(){'));
 assert.match(record,/void syncBackgroundQueue\(shift\.id\)/);
 assert.doesNotMatch(record,/await syncBackgroundQueue\(shift\.id\)/);
 assert.ok(record.indexOf('getPatrolStreetSnapshot()')<record.indexOf("client.from('patrol_road_entries').insert"));
});

test('deduplicação do gravador considera somente o nome da via, não bairro ou referência',()=>{
 assert.match(history,/const signature=street/);
 assert.match(history,/hasPatrolStreetChanged\(lastRecordedStreet,signature\)/);
 assert.match(history,/lastRecordedStreet=signature/);
 assert.match(history,/lastRecordedStreet=safePoints\[safePoints\.length-1\]\.street/);
 assert.doesNotMatch(history,/lastRecordedStreet=\[safePoints/);
});
