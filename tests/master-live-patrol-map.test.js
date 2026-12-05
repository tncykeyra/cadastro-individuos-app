import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [map, styles] = await Promise.all([
  readFile(new URL('../src/master-live-patrol-map.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/master-live-patrol-map.css', import.meta.url), 'utf8')
]);

test('mapa de patrulhamento oferece alternância entre primeira pessoa e visão norte', () => {
  assert.match(map, /id="patrolViewMode"/);
  assert.match(map, /viewMode\.textContent=firstPerson\?'1ª pessoa':'Visão norte'/);
  assert.match(map, /map\.setBearing\?\.\(heading\)/);
  assert.match(map, /map\.setBearing\?\.\(0\)/);
});

test('orientação prioriza rumo do GPS em deslocamento e usa bússola como apoio', () => {
  assert.match(map, /position\.coords\.heading/);
  assert.match(map, /speed>=1\.2\?heading:null/);
  assert.match(map, /deviceorientationabsolute/);
  assert.match(map, /webkitCompassHeading/);
});

test('marcador permanece na posição real e o mapa enquadra a área à frente', () => {
  assert.match(map, /destinationPoint\(point,heading,32\)/);
  assert.match(map, /marker\.setLatLng\(latlng\)/);
  assert.match(map, /followEnabled=false/);
  assert.match(map, /followEnabled=true/);
  assert.match(styles, /\.patrol-device-marker/);
});

test('falha no plugin de rotação não bloqueia o acompanhamento GPS', () => {
  assert.match(map, /loadMapRotation\(\)\.then\(available/);
  assert.doesNotMatch(map, /if\(!window\.L\.Map\.prototype\.setHeading\)throw/);
  assert.match(map, /navigator\.geolocation\.watchPosition/);
  assert.match(map, /map\.setBearing\?\.\(heading\)/);
});
