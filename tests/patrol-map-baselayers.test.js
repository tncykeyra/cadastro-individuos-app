import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../src/master-live-patrol-map.js', import.meta.url), 'utf8');

test('mapa oferece CARTO Voyager sem chave Google e mantém OpenStreetMap alternativo', () => {
  assert.match(source, /basemaps\.cartocdn\.com\/rastertiles\/voyager/);
  assert.match(source, /tile\.openstreetmap\.org/);
  assert.match(source, /L\.control\.layers/);
  assert.match(source, /GPS seguindo/);
  assert.match(source, /patrolStreetName/);
  assert.doesNotMatch(source, /maps\.googleapis\.com|google\.com\/maps\/api/);
});

test('mapa preserva acompanhamento GPS e consulta de endereço', () => {
  assert.match(source, /subscribePatrolLocation/);
  assert.match(source, /reverseGeocode/);
  assert.match(source, /map\.panTo/);
});
