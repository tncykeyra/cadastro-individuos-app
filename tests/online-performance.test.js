import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [main, list, people, pkg, worker, offline, legacy, warrants] = await Promise.all([
  readFile(new URL('../src/main.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/react/RecordsList.jsx', import.meta.url), 'utf8'),
  readFile(new URL('../src/react/PeopleWorkspace.jsx', import.meta.url), 'utf8'),
  readFile(new URL('../package.json', import.meta.url), 'utf8'),
  readFile(new URL('../public/sw.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/offline.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/react/LegacyPageWorkspace.jsx', import.meta.url), 'utf8'),
  readFile(new URL('../src/react/WarrantsWorkspace.jsx', import.meta.url), 'utf8'),
]);

test('listagem online usa paginação no servidor também em Bauru', () => {
  const start = main.indexOf('async function loadPagedActive(entity,orderColumn){');
  const end = main.indexOf('async function loadRelatedSearch', start);
  const source = main.slice(start, end);
  assert.doesNotMatch(source, /Bauru: carregar a coleção completa|activeCityName==='bauru'/);
  assert.match(source, /\.range\(pageNumber\*pageSize,\(pageNumber\+1\)\*pageSize-1\)/);
  assert.match(source, /\.eq\('city_id',cityId\)/);
  assert.match(source, /\.is\('archived_at',null\)/);
  assert.match(source, /stillCurrent\(\)/);
});

test('pesquisa reduz requisições por tecla com debounce e mantém o envio manual', () => {
  assert.match(list, /setTimeout\(\(\) => onSearchRef\.current\(searchValue\), 300\)/);
  assert.match(list, /onClick=\{submitSearch\}/);
  assert.match(list, /event\.key === 'Enter'/);
});

test('cartões carregam imagens sob demanda e mantêm observação de visibilidade', () => {
  assert.match(list, /loading=\{isNearViewport \? "eager" : "lazy"\}/);
  assert.match(list, /fetchPriority=\{isNearViewport \? "high" : "auto"\}/);
  assert.match(list, /const photoObserverPools = new Map\(\)/);
  assert.match(list, /function observePhotoCard\(/);
  assert.match(list, /new IntersectionObserver/);
});

test('eventos online e offline são compartilhados em vez de instalados por cartão', () => {
  assert.match(list, /const connectionSubscribers = new Set\(\)/);
  assert.match(list, /function subscribeConnection\(callback\)/);
  assert.match(list, /useEffect\(\(\) => subscribeConnection\(setIsOnline\), \[\]\)/);
  assert.equal((list.match(/window\.addEventListener\('online', updateConnection\)/g) || []).length, 1);
  assert.equal((list.match(/window\.addEventListener\('offline', updateConnection\)/g) || []).length, 1);
});

test('hidratação consulta galeria legada e escolhe a primeira foto com URL válida', () => {
  assert.match(main, /const legacyIds=lookupIds/);
  assert.match(main, /const valid=resolved\.filter\(photo=>photo\.url\)/);
  assert.match(main, /record\.photos=coverOnly\?\(cover\?\[\{\.\.\.cover,is_cover:true\}\]:\[\]\)/);
  assert.match(main, /legacyIds\.length\s*\?state\.client\.from\(legacyTable\)/);
});

test('MutationObserver dos botões fica restrito aos módulos e ao diálogo', () => {
  assert.match(people, /observeAddedButtons\(host\)/);
  assert.match(people, /observeAddedButtons\(document\.getElementById\('recordDialog'\)\)/);
  assert.doesNotMatch(people, /observer\.observe\(document\.body/);
});

test('nova versão atualiza o shell do service worker', () => {
  assert.match(JSON.parse(pkg).version, /^\d+\.\d+\.\d+$/, 'a versão deve acompanhar o package.json');
  assert.match(worker, /cadastro-app-shell-v259/);
  assert.match(worker, /isAppAsset/);
  assert.match(worker, /12000/);
  assert.match(worker, /9000/);
  assert.match(worker, /key\.startsWith\(CACHE_PREFIX\)/);
  assert.match(main, /sw\.js\?v=201/);
});

test('cache local usa índice composto por usuário, cidade e tabela', () => {
  assert.match(offline, /const DB_VERSION = 2/);
  assert.match(offline, /createIndex\('user_city_table', \['user_id', 'city_id', 'table'\]/);
  assert.match(offline, /store\.index\('user_city_table'\)\.getAll\(\[userId, cityId, table\]\)/);
});

test('workspaces legados observam somente sua área e o diálogo', () => {
  for (const component of [legacy, warrants]) {
    assert.match(component, /observeAddedButtons\(host\)/);
    assert.match(component, /observeAddedButtons\(document\.getElementById\('recordDialog'\)\)/);
    assert.doesNotMatch(component, /observer\.observe\(document\.body/);
  }
});
