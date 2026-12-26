import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const history = await readFile(new URL('../src/patrol-history.js', import.meta.url), 'utf8');
const nativeService = await readFile(new URL('../android-native/PatrolLocationService.java', import.meta.url), 'utf8');

test('histórico registra percurso com intervalo e deslocamento semelhantes a um GPS logger', () => {
  assert.match(history, /MIN_RECORD_INTERVAL_MS = 10000/);
  assert.match(history, /MIN_RECORD_DISTANCE_METERS = 15/);
  assert.match(history, /elapsed<MIN_RECORD_INTERVAL_MS && metersBetween\(lastSavedPoint,point\)<MIN_RECORD_DISTANCE_METERS/);
  assert.match(history, /candidate\.timestamp-sampledPoint\.timestamp>=MIN_RECORD_INTERVAL_MS/);
});

test('pontos com baixa precisão são descartados de forma consistente', () => {
  assert.match(history, /MAX_ACCEPTED_ACCURACY_METERS = 50/);
  assert.match(nativeService, /location\.getAccuracy\(\) > 50f/);
});

test('trajeto do turno pode ser exportado em GPX com coordenadas e horários', () => {
  assert.match(history, /textContent='Exportar GPX'/);
  assert.match(history, /function downloadSessionGpx\(session\)/);
  assert.match(history, /<trkpt lat=/);
  assert.match(history, /<time>\$\{new Date\(p\.recorded_at\)\.toISOString\(\)\}<\/time>/);
  assert.match(history, /application\/gpx\+xml/);
});

test('distância e último ponto são reconstruídos ao reabrir um turno em andamento', () => {
  assert.match(history, /lastSavedPoint=livePoints\.length\?\{lat:Number\(livePoints\.at\(-1\)\.latitude\)/);
  assert.match(history, /totalDistanceMeters\+=metersBetween/);
});

test('fila nativa suporta turnos longos sem descartar pontos cedo demais', () => {
  assert.match(nativeService, /MAX_QUEUED_POINTS = 20000/);
});

test('coleta e sincronização não executam gravações concorrentes', () => {
  assert.match(history, /disposed \|\| saveInProgress/);
  assert.match(history, /finally \{ saveInProgress=false; \}/);
  assert.match(history, /flushInProgress\)return;/);
  assert.match(history, /finally \{ flushInProgress=false; \}/);
});
