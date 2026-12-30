import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [index, main, densityCss, vehiclesCss, people, vehicles, control, pkg, worker, recordsList, recordsCss] = await Promise.all([
  readFile(new URL('../index.html', import.meta.url), 'utf8'),
  readFile(new URL('../src/main.js', import.meta.url), 'utf8'),
  readFile(new URL('../card-density.css', import.meta.url), 'utf8'),
  readFile(new URL('../src/react/vehicles-workspace.css', import.meta.url), 'utf8'),
  readFile(new URL('../src/react/PeopleWorkspace.jsx', import.meta.url), 'utf8'),
  readFile(new URL('../src/react/VehiclesWorkspace.jsx', import.meta.url), 'utf8'),
  readFile(new URL('../src/react/CardDensityControl.jsx', import.meta.url), 'utf8'),
  readFile(new URL('../package.json', import.meta.url), 'utf8'),
  readFile(new URL('../public/sw.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/react/RecordsList.jsx', import.meta.url), 'utf8'),
  readFile(new URL('../src/react/RecordsList.jsx.css', import.meta.url), 'utf8'),
]);

test('seletor controlado aparece apenas nas listas de indivíduos e veículos', () => {
  assert.doesNotMatch(index, /card-density-control/);
  assert.match(people, /!detail && <CardDensityControl value=\{density\} onChange=\{changeDensity\} \/>/);
  assert.match(vehicles, /!detail && <CardDensityControl value=\{density\} onChange=\{changeDensity\} \/>/);
  assert.match(control, /data-card-density="large"/);
  assert.match(control, /data-card-density="compact"/);
  assert.match(control, /onClick=\{\(\) => onChange\('large'\)\}/);
  assert.match(control, /onClick=\{\(\) => onChange\('compact'\)\}/);
  assert.match(vehicles, /useState\(getCardDensity\)/);
  assert.match(main, /\.people-react-shell,\.vehicles-react-shell/);
});

test('modo grande de veículos usa cards ampliados e proporção 3:4', () => {
  assert.match(densityCss, /vehicles-react-shell\[data-card-density="large"\]/);
  assert.match(densityCss, /grid-template-columns:repeat\(auto-fill,minmax\(min\(100%,280px\),1fr\)\)/);
  assert.match(densityCss, /aspect-ratio:3\/4/);
  assert.match(vehiclesCss, /vehicle-cards/);
});

test('modo miniatura fica limitado aos cartões das duas abas', () => {
  assert.match(densityCss, /people-react-shell\[data-card-density="compact"\]/);
  assert.match(densityCss, /vehicles-react-shell\[data-card-density="compact"\]/);
  assert.doesNotMatch(densityCss, /:root\[data-card-density/);
  assert.doesNotMatch(densityCss, /#mainContent \.react-record-grid/);
});

test('versão, cache e atualização do service worker acompanham a correção', () => {
  assert.match(JSON.parse(pkg).version, /^\d+\.\d+\.\d+$/);
  assert.match(worker, /const CACHE = 'cadastro-app-shell-v\d+';/);
  assert.match(worker, /const CACHE_PREFIX = 'cadastro-app-shell-';/);
  assert.match(main, /sw\.js\?v=\d+/);
  assert.match(index, /card-density\.css\?v=5/);
});


test('listagem React efetiva controla densidade e amplia cards de veículos', () => {
  assert.match(recordsList, /CardDensityControl value=\{density\} onChange=\{changeDensity\}/);
  assert.match(recordsList, /data-card-density=\{density\}/);
  assert.match(recordsList, /useState\(getCardDensity\)/);
  assert.match(recordsCss, /react-records-module\[data-card-density="large"\] \.react-record-card\.is-vehicle/);
  assert.match(recordsCss, /aspect-ratio:3\/4/);
  assert.match(recordsCss, /react-records-module\[data-card-density="compact"\] \.react-record-card\.is-vehicle/);
});


test('modo miniatura reduz também os cartões de indivíduos na listagem React efetiva', () => {
  assert.ok(recordsCss.includes('.react-records-module[data-card-density="compact"] .react-record-card.is-person'));
  assert.ok(recordsCss.includes('grid-template-columns:76px minmax(0,1fr)!important'));
  assert.ok(recordsCss.includes('width:58px!important;height:58px!important'));
});

test('miniaturas permanentes de cards usam 960px WebP e prévias maiores são temporárias', () => {
  assert.match(main, /cadastro-photo-cache-v1',5/);
  assert.match(main, /CARD_THUMBNAIL_MAX_EDGE = 960/);
  assert.match(main, /CARD_THUMBNAIL_WEBP_QUALITY = \.82/);
  assert.match(main, /max=1280/);
  assert.match(main, /photo_previews/);
  assert.match(main, /card_thumbnails/);
  assert.match(main, /makeCardThumbnail/);
  assert.match(main, /expires_at=Date\.now\(\)\+24\*60\*60\*1000/);
  assert.match(main, /PHOTO_CACHE_MAX_ITEMS=10000,PHOTO_CACHE_MAX_BYTES=512\*1024\*1024/);
  assert.match(main, /async function prefetchCityCardThumbnails\(\)/);
  assert.match(main, /\.eq\('city_id',cityId\)/);
  assert.match(main, /scheduleCityPhotoPrefetch\(\)/);
});


test('Mapa aparece na navegação inferior real para usuários autorizados', () => {
  assert.match(main, /const defaultBottomIds=viewer\?\['people','vehicles','patrolMap'\]:\['people','vehicles','warrants','patrolMap'\];/);
  assert.match(main, /const bottomIds=selectedBottomIds\.length\?selectedBottomIds:defaultBottomIds/);
  assert.match(main, /const bottomItems=bottomIds\.map/);
  assert.match(main, /\['patrolMap','Mapa'\]/);
  assert.doesNotMatch(main, /Mapa de patrulhamento/);
  assert.match(main, /patrolMap:uiIcon\('map'\)/);
  assert.match(main, /else if\(state\.page==='patrolMap'\)/);
  assert.doesNotMatch(main, /state\.page==='patrolMap'&&!isMasterAdmin\(\)/);
});
