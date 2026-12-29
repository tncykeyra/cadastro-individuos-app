import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [history, service, plugin, migration, historyStyles, menuStyles] = await Promise.all([
  readFile(new URL('../src/patrol-history.js', import.meta.url), 'utf8'),
  readFile(new URL('../android-native/PatrolLocationService.java', import.meta.url), 'utf8'),
  readFile(new URL('../android-native/PatrolBackgroundPlugin.java', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/20261224200000_patrol_history_retention.sql', import.meta.url), 'utf8'),
  readFile(new URL('../src/patrol-history.css', import.meta.url), 'utf8'),
  readFile(new URL('../styles.css', import.meta.url), 'utf8'),
]);

test('patrol history exposes daily copy and selected-day deletion', () => {
  assert.match(history, /Copiar dias selecionados/);
  assert.match(history, /Excluir selecionados/);
  assert.match(history, /navigator\.clipboard\?\.writeText/);
  assert.match(history, /patrol_sessions'\)\.delete\(\)/);
});

test('daily summary presents hourly reference points, roads and neighborhoods', () => {
  assert.match(history, /Pontos de referência por hora/);
  assert.match(history, /Vias identificadas/);
  assert.match(history, /Bairros identificados/);
  assert.match(history, /hourly\.set\(key,point\)/);
});

test('native service queues coordinates only during an active patrol shift', () => {
  assert.match(service, /getBoolean\("patrol_recording_enabled", false\)/);
  assert.match(plugin, /setRecording\(PluginCall call\)/);
  assert.match(plugin, /putBoolean\("patrol_recording_enabled", enabled\)/);
});

test('database permits deleting only the authenticated user completed patrol sessions', () => {
  assert.match(migration, /for delete to authenticated/i);
  assert.match(migration, /user_id = \(select auth\.uid\(\)\)/i);
  assert.match(migration, /status <> 'active'/i);
});

test('mapa do histórico acompanha o ponto atual do dispositivo durante o turno', () => {
  assert.match(history, /followDevice:true,devicePosition/);
  assert.match(history, /L\.circleMarker\(position/);
  assert.match(history, /map\.panTo\(position/);
  assert.match(history, /patrolHistoryMapFollow/);
  assert.match(history, /map\.on\('dragstart'/);
});

test('trajetos históricos antigos continuam enquadrados sem seguir o GPS atual', () => {
  assert.match(history, /showSessionOnMap\(session\.points,\{followDevice:false\}\)/);
  assert.match(history, /map\.fitBounds\(routeLine\.getBounds\(\)/);
});

test('menu inferior quebra nomes longos em duas linhas sem cortar texto', () => {
  assert.match(menuStyles, /-webkit-line-clamp:2/);
  assert.match(menuStyles, /white-space:normal/);
  assert.match(menuStyles, /text-align:center/);
  assert.match(menuStyles, /overflow-wrap:anywhere/);
});

test('controle de seguir GPS permanece acima da camada Leaflet', () => {
  assert.match(historyStyles, /patrol-history-map-follow/);
  assert.match(historyStyles, /z-index:1200/);
});

test('menu lateral e backdrop ficam acima das camadas Leaflet do mapa', async () => {
  const styles = await readFile(new URL('../styles.css', import.meta.url), 'utf8');
  assert.match(styles, /#drawer\.drawer\{z-index:1400!important/);
  assert.match(styles, /#drawerBackdrop\.drawer-backdrop\{z-index:1390!important/);
});
