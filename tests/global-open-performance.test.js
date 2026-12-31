import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [main, globalSearch] = await Promise.all([
  readFile(new URL('../src/main.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/react/GlobalSearch.jsx', import.meta.url), 'utf8'),
]);

test('abertura global encaminha os dados já hidratados e a miniatura ao fluxo de indivíduo e veículo', () => {
  assert.match(globalSearch, /onOpenPerson\?\.\(item\.id, item\)/);
  assert.match(globalSearch, /onOpenVehicle\?\.\(item\.id, item\)/);
  assert.match(main, /onOpenPerson:\(id,record\)=>\{void openPerson\(id,false,true,false,record\)\}/);
  assert.match(main, /onOpenVehicle:\(id,record\)=>\{void openVehicle\(id,false,record\)\}/);
});

test('a pesquisa global apresenta imediatamente a foto e a identificação sem chamar o carregador global de workspace', () => {
  assert.match(main, /function renderRecordOpeningShell\(kind,record\)/);
  assert.match(main, /record\?\.photo_url/);
  assert.match(main, /renderRecordOpeningShell\('people',seedRecord\)/);
  assert.match(main, /renderRecordOpeningShell\('vehicles',seedRecord\)/);
  const personStart = main.indexOf('async function openPerson(');
  const personEnd = main.indexOf('function crimesDisplayText', personStart);
  const vehicleStart = main.indexOf('async function openVehicle(', personEnd);
  const vehicleEnd = main.indexOf('async function copyToClipboard', vehicleStart);
  assert.ok(personStart >= 0 && personEnd > personStart);
  assert.ok(vehicleStart >= 0 && vehicleEnd > vehicleStart);
  assert.doesNotMatch(main.slice(personStart, personEnd), /loadingPage\(/);
  assert.doesNotMatch(main.slice(vehicleStart, vehicleEnd), /loadingPage\(/);
});

test('ficha de indivíduo e veículo mantém hidratação detalhada e galeria individual', () => {
  assert.match(main, /galleryPhotos\('people',p\)/);
  assert.match(main, /galleryPhotos\('vehicles',v\)/);
  assert.match(main, /renderPeopleWorkspace\([\s\S]*?detailData/);
  assert.match(main, /renderVehicleWorkspace\('','detail'/);
});
