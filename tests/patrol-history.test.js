import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [history, service, plugin, migration] = await Promise.all([
  readFile(new URL('../src/patrol-history.js', import.meta.url), 'utf8'),
  readFile(new URL('../android-native/PatrolLocationService.java', import.meta.url), 'utf8'),
  readFile(new URL('../android-native/PatrolBackgroundPlugin.java', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/20261224200000_patrol_history_retention.sql', import.meta.url), 'utf8'),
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
