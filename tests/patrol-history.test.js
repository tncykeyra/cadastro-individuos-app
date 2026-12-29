import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [history, map, migration, historyStyles, menuStyles] = await Promise.all([
  readFile(new URL('../src/patrol-history.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/nearby-map.js', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/20261229190000_patrol_road_entries.sql', import.meta.url), 'utf8'),
  readFile(new URL('../src/patrol-history.css', import.meta.url), 'utf8'),
  readFile(new URL('../styles.css', import.meta.url), 'utf8'),
]);

test('histórico oferece iniciar, pausar, retomar e finalizar turno', () => {
  assert.match(history, /INICIAR/);
  assert.match(history, /PAUSAR/);
  assert.match(history, /RETOMAR/);
  assert.match(history, /FINALIZAR/);
  assert.match(history, /MAX_SHIFT_MS=12\*60\*60\*1000/);
});

test('histórico grava somente nome da via e horário a cada 30 segundos', () => {
  assert.match(history, /RECORD_INTERVAL_MS=30000/);
  assert.match(history, /patrol_road_entries/);
  assert.match(history, /street:street\.slice/);
  assert.match(history, /recorded_at:new Date\(\)\.toISOString\(\)/);
  assert.doesNotMatch(history, /latitude|longitude|navigator\.geolocation|reverseGeocode/);
});

test('nome da via é lido do valor apresentado pela aba Mapa', () => {
  assert.match(map, /cadastro-current-street-v1/);\n  assert.match(map, /publishDisplayedStreet\(displayedStreet\)/);\n  assert.match(map, /Date\.now\(\)-lastReverseAt>=25000/);\n  assert.match(map, /distanceKm\([^;]+>0\.01/);
  assert.match(history, /cadastro-current-street-v1/);
  assert.match(history, /nearbyStreet/);\n  assert.match(history, /75\\*1000/);
});

test('histórico mantém retenção de 24 horas e permite exclusão manual', () => {
  assert.match(history, /RETENTION_MS=24\*60\*60\*1000/);
  assert.match(history, /patrol_sessions'\)\.delete\(\)/);
  assert.match(history, /Excluir/);
  assert.match(migration, /on delete cascade/i);
});

test('tabela de vias não armazena coordenadas GPS e aplica RLS por operador e cidade', () => {
  assert.match(migration, /create table if not exists public\.patrol_road_entries/);
  assert.match(migration, /street text not null/);
  assert.match(migration, /recorded_at timestamptz not null/);
  assert.doesNotMatch(migration, /latitude|longitude/);
  assert.match(migration, /enable row level security/i);
  assert.match(migration, /auth\.uid\(\)/i);
});

test('menu inferior mantém nomes longos legíveis', () => {
  assert.match(menuStyles, /-webkit-line-clamp:2/);
  assert.match(menuStyles, /white-space:normal/);
  assert.match(menuStyles, /text-align:center/);
  assert.match(menuStyles, /overflow-wrap:anywhere/);
});

test('estilos do histórico preservam a linha do tempo e controles responsivos', () => {
  assert.match(historyStyles, /patrol-history-controls/);
  assert.match(historyStyles, /patrol-history-points/);
  assert.match(historyStyles, /@media\(max-width:600px\)/);
});
