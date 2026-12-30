import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const moduleSource = await readFile(new URL('../src/patrol-history.js', import.meta.url), 'utf8');
const mapSource = await readFile(new URL('../src/master-live-patrol-map.js', import.meta.url), 'utf8');
const mainSource = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
const migration = await readFile(new URL('../supabase/migrations/20261229190000_patrol_road_entries.sql', import.meta.url), 'utf8');

test('histórico persiste coordenadas da via e da referência sem iniciar GPS próprio', () => {
  assert.match(moduleSource,/latitude:/);assert.match(moduleSource,/reference_latitude:/);assert.match(moduleSource,/latitude:/);assert.match(moduleSource,/reference_latitude:/);assert.doesNotMatch(moduleSource,/navigator\\.geolocation|accuracy_m|startPatrolLocation|subscribePatrolLocation/);
  assert.match(moduleSource, /getPatrolStreetSnapshot/);
});

test('histórico lê o nome da via exibido na aba Mapa', () => {
  assert.match(mapSource, /getPatrolStreetSnapshot/);
  assert.match(mapSource, /cadastro-current-street-change/);
  assert.match(moduleSource, /hasPatrolStreetChanged/);
});

test('histórico exige início manual e permite pausar, retomar e finalizar', () => {
  assert.match(moduleSource, /INICIAR/);
  assert.match(moduleSource, /PAUSAR/);
  assert.match(moduleSource, /RETOMAR/);
  assert.match(moduleSource, /FINALIZAR/);
  assert.match(mainSource, /mountPatrolHistory/);
});

test('histórico grava nome da via e horário no banco', () => {
  assert.match(moduleSource, /patrol_road_entries/);
  assert.match(moduleSource, /street:street\.slice/);
  assert.match(moduleSource, /recorded_at:new Date\(\)\.toISOString\(\)/);
  assert.match(migration, /create table if not exists public\.patrol_road_entries/);
});

test('o banco restringe leitura e gravação ao operador e à cidade ativa', () => {
  assert.match(migration, /enable row level security/i);
  assert.match(migration, /auth\.uid\(\)/i);
  assert.match(migration, /public\.can_access_city\(city_id\)/i);
  assert.match(migration, /s\.status = 'active'/i);
});

test('menu personalizado mantém o atalho do histórico', () => {
  assert.match(mainSource, /cadastro-menu-patrol-history-placement-v1/);
  assert.match(mainSource, /savedSideItems\.push\('patrolHistory'\)/);
  assert.match(mainSource, /savedBottomItems\.push\('patrolHistory'\)/);
});
