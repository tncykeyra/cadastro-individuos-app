import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [main, records, interest, fiscalization] = await Promise.all([
  readFile(new URL('../src/main.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/react/RecordsList.jsx', import.meta.url), 'utf8'),
  readFile(new URL('../src/vehicle-interest.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/fiscalization.js', import.meta.url), 'utf8')
]);

test('indivíduos e veículos pesquisam automaticamente após debounce de 300 ms sem recriar o campo', () => {
  assert.match(records, /setTimeout\(\(\) => onSearchRef\.current\(searchValue\), 300\)/);
  assert.match(records, /const submitSearch = \(\) =>/);
  assert.match(records, /onSearchInput\?\.\(nextValue\)/);
  assert.match(main, /onSearchInput:value=>\{state\.searchInput=String\(value\?\?''\);clearTimeout\(state\.searchTimer\);state\.searchRequest\+\+\}/);
  assert.match(main, /const onSearch=async value=>/);
  assert.match(main, /if\(!peopleReactRoot\)peopleReactRoot=createRoot\(root\)/);
  assert.match(main, /if\(!vehicleReactRoot\)vehicleReactRoot=createRoot\(root\)/);
});

test('mandados filtram a lista a cada alteração e pesquisam associações automaticamente', () => {
  assert.match(main, /warrantSearchInput\.addEventListener\('input',\(\)=>\{state\.warrantQuery=warrantSearchInput\.value;filterWarrantList\(\)\}\)/);
  assert.match(main, /warrantSearchTimers\.set\(warrantId,setTimeout\(\(\)=>\{if\(personSearch\.isConnected/);
  assert.match(main, /container\.innerHTML=results\?\.length\?results\.map\(person=>/);
});

test('pesquisas de associação de indivíduos e veículos usam debounce sem desmontar o diálogo', () => {
  assert.match(main, /associationSearchTimer=setTimeout\(\(\)=>void renderResults\(\),300\)/);
  assert.match(main, /personSearchTimer=setTimeout\(\(\)=>void renderPeopleResults\(\),300\)/);
});

test('veículos de interesse pesquisam a lista e veículos associados em tempo real', () => {
  assert.match(interest, /listSearchTimer=setTimeout\(\(\)=>/);
  assert.match(interest, /interestSearchTimer=setTimeout\(\(\)=>/);
  assert.match(main, /onRefresh:async\(\)=>\{const input=\$\('#interestSearch'\),restore=input&&document\.activeElement===input/);
  assert.match(main, /next\.focus\(\{preventScroll:true\}\)/);
});

test('fiscalização mantém filtragem imediata por evento input', () => {
  assert.match(fiscalization, /root\.addEventListener\('input',[\s\S]*?if \(event\.target\?\.id === 'fiscalizationSearch'\) applyGuideFilters\(\)/);
});


test('resultados da pesquisa não aguardam fotos e a busca relacionada é postergada para não disputar recursos com a pesquisa principal', () => {
  const renderStart = main.indexOf('async function renderRecordsNative(){');
  const renderEnd = main.indexOf('function foldName(', renderStart);
  const render = main.slice(renderStart, renderEnd);
  assert.doesNotMatch(render, /await Promise\.all\(\[galleryPhotosForRecords/);
  assert.match(render, /galeria é carregada em segundo plano/);
  assert.match(main, /result_limit:8\}\);if\(error\|\|requestId!==state\.searchRequest/);
  assert.match(main, /state\.relatedSearchTimer=setTimeout\(\(\)=>\{if\(requestId===state\.searchRequest&&state\.query\.trim\(\)===query\)void loadRelatedSearch/);
});


test('cards React carregam fotos em segundo plano e atualizam a mesma raiz sem perder foco', () => {
  assert.match(main, /listProps\.onPhotoVisible=/);
  assert.match(main, /listProps\.onPhotoVisible=/);
  assert.match(main, /renderRoot\.render\(React\.createElement\(RecordsList,listProps\)\)/);
  assert.match(main, /photoRequest!==state\.searchRequest\|\|state\.page!==photoPage/);
});


test('fotos priorizam cartões visíveis e ajustam antecipação à velocidade da conexão', () => {
  assert.match(records, /new IntersectionObserver/);
  assert.match(records, /rootMargin = connection\?\.saveData \? '0px'/);
  assert.match(records, /onScreen \? 2 : 1/);
  assert.match(main, /function getPhotoBatchSize\(\)/);
  assert.match(main, /b\.priority-a\.priority/);
  assert.match(main, /window\.addEventListener\('online',\(\)=>\{scheduleRecordPhotoDrain\(\);void refreshOfflineNetworkStatus\(\);scheduleCityPhotoPrefetch\(\);scheduleCityOfflineSnapshotSync\(\);updateOfflineDataReadiness\(\)\}\)/);
  assert.ok(records.includes('onPhotoVisible(record, entity, onScreen ? 2 : 1)'));
  assert.match(main, /pendingRecordPhotoLoads=\{people:new Map\(\),vehicles:new Map\(\)\}/);
  assert.match(main, /slice\(0,getPhotoBatchSize\(\)\)/);
  assert.match(main, /listProps\.onPhotoVisible=/);
  assert.doesNotMatch(main, /galleryPhotosForRecords\(entity,visible\)/);
});


test('cache local ampliado guarda miniaturas otimizadas, usa LRU e respeita a quota do aparelho', () => {
  assert.match(main, /indexedDB\.open\('cadastro-photo-cache-v1',5\)/);
  assert.match(main, /createObjectStore\('records'/);
  assert.match(main, /convertToBlob\(\{type:'image\/webp',quality:\.74\}\)/);
  assert.match(main, /max=640/);
  assert.match(main, /CARD_THUMBNAIL_MAX_EDGE = 960/);
  assert.match(main, /PHOTO_CACHE_MAX_ITEMS=10000/);
  assert.match(main, /PHOTO_CACHE_MAX_BYTES=512\*1024\*1024/);
  assert.match(main, /last_access_at/);
  assert.match(main, /quota\*\.4/);
  assert.match(main, /navigator\.storage\.persist/);
  assert.match(main, /expires_at:now\+300000/);
  assert.match(main, /readCachedRecords\(cacheKey\)/);
  assert.match(records, /data-cache-photo-path=\{cover\.photo_path/);
  assert.match(main, /clearPhotoCache\(oldUserId\)/);
});


test('indivíduos e veículos permitem no máximo 50 cadastros por página', () => {
  assert.match(records, /\[15, 30, 50\]\.map\(size/);
  assert.doesNotMatch(records, /\[15, 30, 50, 100\]/);
  assert.match(main, /listPageSize:Math\.max\(1,Math\.min\(50,Number\(value\.listPageSize\)\|\|30\)\)/);
  assert.match(main, /state\.listPageSize=Math\.max\(1,Math\.min\(50,Number\(size\)\|\|30\)\)/);
  assert.match(main, /const sizes=\[30,50\]/);
});

test('cache de listagens é isolado por usuário/cidade e mantém até 80 páginas por cinco minutos', () => {
  assert.match(main, /const recordMemoryCache=new Map\(\)/);
  assert.match(main, /expires_at:now\+300000/);
  assert.match(main, /while\(recordMemoryCache\.size>80\)/);
  assert.match(main, /while\(records\.length>80\)/);
  assert.match(main, /state\.activeCityId!==cityId/);
  assert.match(main, /state\.letter!==letter/);
});

test('cards carregam somente a capa em lotes limitados e persistem a imagem no IndexedDB antes de exibi-la', () => {
  assert.ok(main.includes('slice(0,getPhotoBatchSize())'));
  assert.ok(main.includes('galleryPhotosForRecords(photoEntity,batch,{coverOnly:true})'));
  assert.ok(main.includes('async function resolveCachedCardPhoto(path,url)'));
  assert.ok(main.includes("indexedDB.open('cadastro-photo-cache-v1',5)"));
  assert.ok(main.includes("writeCachedPhoto(key,blob,'card_thumbnails')"));
  assert.ok(main.includes('URL.createObjectURL(thumbnail||blob)'));
  assert.ok(records.includes("'220px 0px'"));
  assert.ok(records.includes("'140px 0px'"));
  assert.ok(records.includes("'80px 0px'"));
  assert.ok(main.includes('return 3'));
});
