import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const moduleSource = await readFile(new URL('../src/patrol-history.js', import.meta.url), 'utf8');
const locationSource = await readFile(new URL('../src/patrol-location.js', import.meta.url), 'utf8');
const mainSource = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
const migration = await readFile(new URL('../supabase/migrations/20261224190000_manual_patrol_history.sql', import.meta.url), 'utf8');
const nativeService = await readFile(new URL('../android-native/PatrolLocationService.java', import.meta.url), 'utf8');
const nativePlugin = await readFile(new URL('../android-native/PatrolBackgroundPlugin.java', import.meta.url), 'utf8');

test('estado de distância e geocodificação da fila é declarado no escopo do módulo', () => {
  assert.match(moduleSource, /let totalDistanceMeters=0,lastQueueGeocodeAt=0/);
});

test('o mapa acompanha pontos novos e coordenadas sincronizadas em segundo plano', () => {
  assert.match(moduleSource, /livePoints\.push\(\{latitude:point\.lat,longitude:point\.lng,recorded_at:recordedAt\}\)/);
  assert.match(moduleSource, /void showSessionOnMap\(livePoints,\{followDevice:true,devicePosition:point\}\)/);
  assert.match(moduleSource, /livePoints=allPoints\|\|\[\]/);
});

test('GPS permanece ativo durante a sessão autenticada, mesmo sem turno', () => {
  assert.match(mainSource, /function syncPatrolLocation\(\)\{if\(state\.session\?\.user\?\.id&&state\.cityContextReady&&!state\.cityAccessError&&state\.activeCityId\)void startPatrolLocation\(\);else void stopPatrolLocation\(\)\}/);
  assert.doesNotMatch(moduleSource, /await stopPatrolLocation\(\);\s*await flushNativeQueue\(\)/);
  assert.match(moduleSource, /GPS continua ativo para a aba Mapa/);
});

test('histórico de patrulhamento exige início manual e sessão autenticada', () => {
  assert.match(moduleSource, /patrol_sessions/);
  assert.match(moduleSource, /INICIAR PATRULHAMENTO|INICIAR/);
  assert.match(moduleSource, /FINALIZAR PATRULHAMENTO|FINALIZAR/);
  assert.match(moduleSource, /activeShift/);
  assert.match(mainSource, /mountPatrolHistory/);
  assert.doesNotMatch(mainSource, /hasActivePatrolShift/);
});

test('GPS permanece ativo na sessão autenticada e a gravação é controlada pelo turno', () => {
  assert.match(mainSource, /function syncPatrolLocation\(\)\{if\(state\.session\?\.user\?\.id&&state\.cityContextReady&&!state\.cityAccessError&&state\.activeCityId\)void startPatrolLocation\(\);else void stopPatrolLocation\(\)\}/);
  assert.match(moduleSource, /setRecording\(\{enabled:true\}\)/);
  assert.match(moduleSource, /setRecording\(\{enabled:false\}\)/);
});

test('menu personalizado recebe o novo item histórico sem apagar preferências', () => {
  assert.match(mainSource, /cadastro-menu-patrol-history-placement-v1/);
  assert.match(mainSource, /savedSideItems\.push\('patrolHistory'\)/);
  assert.match(mainSource, /savedBottomItems\.push\('patrolHistory'\)/);
});

test('o APK exige o serviço nativo e mantém GPS/rede como provedores alternativos', () => {
  assert.match(locationSource, /await PatrolBackground\.start\(\)/);
  assert.doesNotMatch(moduleSource, /Não foi possível iniciar o serviço nativo de GPS em primeiro plano/);
  assert.match(nativeService, /LocationManager\.GPS_PROVIDER/);
  assert.match(nativeService, /LocationManager\.NETWORK_PROVIDER/);
  assert.match(nativeService, /requestAvailableProviders/);
});

test('o banco restringe leitura ao policial e à cidade ativa', () => {
  assert.match(migration, /enable row level security/i);
  assert.match(migration, /user_id = \(select auth\.uid\(\)\)/i);
  assert.match(migration, /public\.can_access_city\(city_id\)/i);
  assert.match(migration, /s\.status = 'active'/i);
});

test('o serviço Android guarda pontos em fila para sincronizar após voltar ao app', () => {
  assert.match(nativeService, /patrol_pending_locations/);
  assert.match(nativePlugin, /getPendingLocations/);
  assert.match(nativePlugin, /clearPendingLocations/);
});
