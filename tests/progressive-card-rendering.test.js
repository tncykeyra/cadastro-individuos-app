import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [main, list] = await Promise.all([
  readFile(new URL('../src/main.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/react/RecordsList.jsx', import.meta.url), 'utf8'),
]);

test('cards de indivíduos e veículos só iniciam hidratação ao se aproximarem da tela', () => {
  assert.match(list, /new IntersectionObserver\(entries =>/);
  assert.match(list, /observer\.observe\(node\)/);
  assert.match(list, /if \(!entry\) return/);
  assert.match(list, /onPhotoVisible\(record, entity, onScreen \? 2 : 1\)/);
  assert.match(main, /listProps\.onPhotoVisible=\(record,photoEntity,priority=1\)=>enqueueRecordPhotoLoad/);
});

test('pré-carregamento progressivo usa margens curtas conforme a rede', () => {
  assert.match(list, /saveData \? '0px'/);
  assert.match(list, /\['slow-2g', '2g'\]\.includes\(type\) \? '80px 0px'/);
  assert.match(list, /type === '3g' \? '140px 0px' : '220px 0px'/);
  assert.doesNotMatch(list, /760px 0px|320px 0px/);
});

test('fila de fotos aumenta a concorrência de carregamento em redes normais', () => {
  assert.match(main, /function getPhotoBatchSize\(\)/);
  assert.match(main, /if\(type==='3g'\)return 3/);
  assert.match(main, /return 6/);
  assert.match(main, /\.slice\(0,getPhotoBatchSize\(\)\)/);
  assert.match(main, /await first\.loadBatch\(first\.entity,batch\.map\(item=>item\.record\)\)/);
});

test('fila prioriza cards visíveis, remove entradas antigas e evita duplicidade', () => {
  assert.match(main, /candidates\.sort\(\(a,b\)=>b\.priority-a\.priority\|\|a\.sequence-b\.sequence\)/);
  assert.match(main, /item\.token!==recordsPhotoRenderToken/);
  assert.match(main, /if\(existing\)\{if\(priority>existing\.priority\)existing\.priority=priority\}/);
  assert.match(main, /const pendingRecordPhotoLoads=\{people:new Map\(\),vehicles:new Map\(\)\}/);
});

test('rolagem e renderização não criam filas paralelas sem limite', () => {
  assert.match(main, /if\(recordPhotoLoadTimer!==null\|\|recordPhotoLoadRunning\|\|!navigator\.onLine\)return/);
  assert.match(main, /recordPhotoLoadRunning=true/);
  assert.match(main, /finally\{recordPhotoLoadRunning=false/);
  assert.match(main, /Object\.values\(pendingRecordPhotoLoads\)\.forEach\(queue=>queue\.clear\(\)\)/);
});


test('cards carregam o enquadramento salvo da capa mesmo quando photo_path principal está preenchido', async () => {
  const main = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
  const list = await readFile(new URL('../src/react/RecordsList.jsx', import.meta.url), 'utf8');
  const styles = await readFile(new URL('../src/react/RecordsList.jsx.css', import.meta.url), 'utf8');
  assert.match(main, /const lookupIds=records\.map\(record=>record\.id\)/);
  assert.match(main, /crop_position,created_at/);
  assert.match(list, /photo\?\.crop_position \|\| record\.photo_position/);
  assert.doesNotMatch(styles, /object-position:center 50%!important/);
  assert.doesNotMatch(styles, /object-position:center 20%!important/);
});

test('cards exibem a URL assinada sem aguardar a miniatura e não aguardam prévia maior', () => {
  assert.match(main, /if\(cover\.url&&isWifiForPhotoPrefetch\(\)\)void cacheCityCardThumbnail/);
  assert.match(main, /renderRoot\.render\(React\.createElement\(RecordsList,listProps\)\)/);
  assert.doesNotMatch(main, /const preview=await resolveCachedCardPreview\(cover\.photo_path,cover\.url\)/);
  assert.match(list, /loading=\{isNearViewport \? "eager" : "lazy"\}/);
});


test('cards próximos da tela recebem prioridade de rede sem antecipar downloads distantes', () => {
  assert.match(list, /const \[isNearViewport, setIsNearViewport\] = useState\(false\)/);
  assert.match(list, /setIsNearViewport\(true\)/);
  assert.match(list, /loading=\{isNearViewport \? "eager" : "lazy"\}/);
  assert.match(list, /fetchPriority=\{isNearViewport \? "high" : "auto"\}/);
  assert.match(list, /connection\?\.saveData \? '0px'/);
});


test('cards recuperam uma falha transitória de URL assinada sem repetir indefinidamente', () => {
  assert.match(list, /photoRetryCount < 1/);
  assert.match(list, /onPhotoRetry\?\.\(record, entity, cover\.url\)/);
  assert.match(main, /listProps\.onPhotoRetry=\(record,photoEntity,failedUrl\)=>/);
  assert.match(main, /photoUrls\.delete\(key\);photoUrlExpiresAt\.delete\(key\)/);
  assert.match(main, /enqueueRecordPhotoLoad\(photoEntity,record,loadPhotoBatch,3,photoRenderToken\)/);
  assert.match(list, /String\(cover\.url\)\.startsWith\('blob:'\)/);
});


test('paginação evita duas contagens exatas na mesma consulta de veículos', () => {
  const start = main.indexOf('async function loadPagedActive(');
  const end = main.indexOf('async function loadRelatedSearch', start);
  const source = main.slice(start, end);
  assert.match(source, /buildQuery\(page,entity==='vehicles'\)/);
  assert.match(source, /const countPromise=entity==='people'\?countExact\(\):Promise\.resolve\(null\)/);
  assert.match(source, /Number\(result\.count\?\?pageCountFloor\(rawData\)\)/);
});

test('paginação descarta respostas após mudança de página ou pesquisa', () => {
  const start = main.indexOf('async function loadPagedActive(');
  const end = main.indexOf('async function loadRelatedSearch', start);
  const source = main.slice(start, end);
  assert.ok(source.includes('const cachedRows=await mergePendingRecords(cached.data||[],entity,userId,cityId,orderColumn);\\n  if(!stillCurrent())return []'));
  assert.ok(source.includes('const data=await mergePendingRecords(rawData,entity,userId,cityId,orderColumn);\\n if(!stillCurrent())return []'));
  assert.ok(source.includes('const data=fresh.data||[],visible=await mergePendingRecords(data,entity,userId,cityId,orderColumn);\\n   if(!stillCurrent())return;'));
});
