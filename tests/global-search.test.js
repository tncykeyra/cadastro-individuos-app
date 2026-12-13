import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const component = await readFile(new URL('../src/react/GlobalSearch.jsx', import.meta.url), 'utf8');
const main = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
const styles = await readFile(new URL('../src/react/global-search.css', import.meta.url), 'utf8');

test('pesquisa global fica restrita às telas comuns autorizadas', () => {
  for (const page of ["'people'","'warrants'","'vehicles'","'fiscalization'","'patrolMap'"]) assert.ok(main.includes(page));
  assert.match(main, /state\.cityContextReady&&!state\.cityAccessError&&state\.activeCityId/);
  assert.match(main, /syncGlobalSearch\(\)/);
});

test('pesquisa global limita consultas online à cidade vinculada e exclui arquivados', () => {
  assert.match(component, /\.eq\('city_id', cityId\)/);
  assert.match(component, /\.is\('archived_at', null\)/);
  assert.match(component, /getCachedRecordPages\(\{ userId, cityId, table:/);
  assert.match(component, /getPendingMutations\(\{ userId, cityId, table:/);
});

test('pesquisa abrange identificação, endereço, anotações e veículos', () => {
  for (const field of ['full_name','alias','cpf_digits','rg','address_primary','address_secondary','notes','occurrence_notes','occurrence_reference']) assert.ok(component.includes(field));
  for (const field of ['plate','make','model']) assert.ok(component.includes(field));
  assert.match(component, /setTimeout\(async \(\) =>/);
  assert.match(component, /requestRef\.current/);
});

test('botão flutuante respeita a área segura e tem acessibilidade', () => {
  assert.match(component, /aria-label="Abrir pesquisa global"/);
  assert.match(styles, /env\(safe-area-inset-bottom\)/);
  assert.match(styles, /position:fixed/);
  assert.match(styles, /max-height:min\(/);
});

test('resultados exibem miniaturas de indivíduos e veículos com fallback sem foto', () => {
  assert.match(component, /global-search-result-photo/);
  assert.match(component, /item\.photo_url/);
  assert.match(component, /loading="lazy"/);
  assert.match(component, /onError=/);
  assert.match(component, /onLoadPhotos/);
  assert.match(component, /photo_path/);
  assert.doesNotMatch(component, /select\([^\n]*photo_position/);
  assert.match(main, /onLoadPhotos:async/);
  assert.match(main, /galleryPhotosForRecords\(entity,hydrated,\{coverOnly:true\}\)/);
  assert.match(main, /record\.photo_url=cover\?\.url\|\|''/);
  assert.match(styles, /global-search-result-photo img/);
  assert.match(styles, /global-search-result-photo-fallback/);
});

test('atalho de inclusão fica ao lado da pesquisa global no rodapé', () => {
  assert.match(component, /global-search-actions/);
  assert.match(component, /global-search-add-fab/);
  assert.match(component, /onAddPerson/);
  assert.match(component, /onAddVehicle/);
  assert.match(styles, /global-search-actions\{position:fixed/);
  assert.match(main, /onAddPerson:!isReadOnlyViewer/);
  assert.match(main, /onAddVehicle:!isReadOnlyViewer/);
});
