import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../src/master-live-patrol-map.js', import.meta.url), 'utf8');

test('mapa utiliza exclusivamente OpenStreetMap gratuito, sem camada CARTO ou chave de API', () => {
  assert.match(source, /tile\.openstreetmap\.org/);
  assert.match(source, /OpenStreetMap/);
  assert.doesNotMatch(source, /cartocdn|CARTO|L\.control\.layers|maps\.googleapis\.com|google\.com\/maps\/api/);
});

test('mapa preserva acompanhamento GPS, marcador, precisão e consulta de endereço', () => {
  assert.match(source, /subscribePatrolLocation/);
  assert.match(source, /startPatrolStreetResolver/);
  assert.match(source, /map\.panTo/);
  assert.match(source, /patrolStreetName/);
  assert.match(source, /accuracyCircle/);
});

test('mapa cria os elementos antes de renderizar o endereço salvo e iniciar listeners', () => {
  assert.ok(source.indexOf('root.innerHTML=') < source.indexOf('renderStreet(getPatrolStreetSnapshot())'));
  assert.ok(source.indexOf("const streetName=$('#patrolStreetName')") < source.indexOf('renderStreet(getPatrolStreetSnapshot())'));
  assert.match(source, /releaseStreetResolver=startPatrolStreetResolver\(\)/);
  assert.doesNotMatch(source, /showAddress\(savedAddress\)/);
});
test('mapa renderiza bairro no formato compartilhado do resolvedor', () => {
  assert.match(source, /neighborhood\|\|neighbourhood/);
  assert.match(source, /cadastro-current-street-change/);
});
