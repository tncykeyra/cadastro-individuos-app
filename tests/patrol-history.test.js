import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { matchesPatrolHistoryQuery, comparePatrolSessionOrder } from '../src/patrol-history-filters.js';

const [history, map, migration, landmarkMigration, historyStyles, menuStyles, referenceMigration] = await Promise.all([
  readFile(new URL('../src/patrol-history.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/master-live-patrol-map.js', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/20261229190000_patrol_road_entries.sql', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/20261230033000_patrol_neighborhood_landmark.sql', import.meta.url), 'utf8'),
  readFile(new URL('../src/patrol-history.css', import.meta.url), 'utf8'),
  readFile(new URL('../styles.css', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/20261230130000_patrol_reference_text_update_policy.sql', import.meta.url), 'utf8'),
]);

test('histórico oferece iniciar, pausar, retomar e finalizar turno', () => {
  assert.match(history, /INICIAR/);
  assert.match(history, /PAUSAR/);
  assert.match(history, /RETOMAR/);
  assert.match(history, /FINALIZAR/);
  assert.match(history, /MAX_SHIFT_MS=12\*60\*60\*1000/);
});

test('histórico verifica a via a cada cinco segundos e grava somente quando a rua muda', () => {
  assert.match(history, /RECORD_INTERVAL_MS=5000/);
  assert.match(history, /hasPatrolStreetChanged\(lastRecordedStreet,signature\)/);
  assert.match(history, /const signature=\[street,neighborhood,reference\]/);
  assert.match(history, /reference:reference\.slice/);
  assert.match(history, /hasPatrolStreetChanged/);
  assert.match(history, /patrol_road_entries/);
  assert.match(history, /street:street\.slice/);
  assert.match(history, /recorded_at:new Date\(\)\.toISOString\(\)/);
  assert.doesNotMatch(history,/latitude|longitude|reference_latitude|reference_longitude/);
  assert.match(history,/No PWA/);assert.match(history,/fila local durável/);
});

test('nome da via é lido do valor apresentado pela aba Mapa', () => {
  assert.match(map, /getPatrolStreetSnapshot/);
  assert.match(map, /renderStreet/);
  assert.match(map, /cadastro-current-street-change/);
  assert.match(map, /subscribePatrolLocation/);
  assert.match(map, /startPatrolStreetResolver/);
  assert.match(history, /getPatrolStreetSnapshot/);
});

test('histórico oferece cópia completa sem coordenadas',()=>{
  assert.match(history,/patrolCopy/);
  assert.match(history,/Copiar histórico completo/);
  assert.match(history,/navigator\.clipboard\?\.writeText/);
  assert.match(history,/sanitizeHistoryText/);
  assert.doesNotMatch(history,/reference_latitude|reference_longitude/);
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
  assert.match(landmarkMigration, /add column if not exists neighborhood text/i);
  assert.match(landmarkMigration, /add column if not exists reference text/i);
  assert.match(landmarkMigration, /notify pgrst, 'reload schema'/i);
  assert.match(referenceMigration,/grant update \(reference\)/i);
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


test('histórico permite buscar via, bairro e referência e ordenar turnos sem alterar os dados', () => {
  assert.match(history, /id="patrolSearch"/);
  assert.match(history, /Buscar via, bairro ou referência/);
  assert.match(history, /id="patrolSort"/);
  assert.match(history, /Mais recentes primeiro/);
  assert.match(history, /Mais antigos primeiro/);
  assert.match(history, /applyHistoryFilters/);
  assert.match(history, /toLocaleLowerCase\('pt-BR'\)/);
  assert.match(history, /data-started-at|dataset\.startedAt/);
  assert.match(history, /patrolFilterEmpty/);
  assert.match(history, /addEventListener\('input',applyHistoryFilters\)/);
  assert.match(history, /addEventListener\('change',applyHistoryFilters\)/);
});


test('filtro de patrulhamento pesquisa texto sem diferenciar acentos e ordena os turnos', () => {
  assert.equal(matchesPatrolHistoryQuery('Avenida São João — Centro — referência: Praça da Matriz', 'sao joao'), true);
  assert.equal(matchesPatrolHistoryQuery('Avenida São João — Centro', 'jardim'), false);
  assert.equal(matchesPatrolHistoryQuery('Rua das Flores', ''), true);
  assert.ok(comparePatrolSessionOrder('200','100','newest') < 0);
  assert.ok(comparePatrolSessionOrder('200','100','oldest') > 0);
});
