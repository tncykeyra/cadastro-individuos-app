import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [main, list, helper] = await Promise.all([
  readFile(new URL('../src/main.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/react/RecordsList.jsx', import.meta.url), 'utf8'),
  readFile(new URL('../src/react/RecordsList.jsx.css', import.meta.url), 'utf8'),
]);

test('cards criam miniaturas WebP de 480 px a partir da imagem já decodificada', () => {
  const start = main.indexOf('async function cacheLoadedCardThumbnail(');
  const end = main.indexOf('async function makePhotoPreview(', start);
  const source = main.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(source, /createImageBitmap\(image\)/);
  assert.match(source, /const max=480/);
  assert.match(source, /new OffscreenCanvas\(width,height\)/);
  assert.match(source, /convertToBlob\(\{type:'image\/webp',quality:\.68\}\)/);
  assert.match(source, /writeCachedPhoto\(key,blob,'card_thumbnails'\)/);
});

test('a miniatura é gerada após o carregamento da foto do card, sem nova requisição', () => {
  assert.match(list, /onPhotoLoaded\?\.\(record, entity, cover\.photo_path, event\.currentTarget\)/);
  assert.match(main, /listProps\.onPhotoLoaded=\(record,photoEntity,path,image\)=>\{if\(path&&image\)void cacheLoadedCardThumbnail\(path,image\)\}/);
  assert.doesNotMatch(main, /cacheLoadedCardThumbnail[\s\S]{0,350}fetch\(/);
});

test('miniaturas derivadas são guardadas no IndexedDB privado já existente por usuário/cidade/caminho', () => {
  assert.match(main, /cardPhotoCacheKey\(path,'thumb'\)/);
  assert.match(main, /writeCachedPhoto\(key,blob,'card_thumbnails'\)/);
  assert.match(main, /async function resolveCachedCardPhoto\(path,url\)/);
  assert.match(main, /const cardKey=cardPhotoCacheKey\(path,'thumb'\)/);
  assert.match(main, /card_thumbnails/);
});

test('a miniatura é criada também de fotos originais já baixadas, sem forçar rede móvel', () => {
  const start = main.indexOf('const loadPhotoBatch=async(photoEntity,batch)=>{');
  const end = main.indexOf('listProps.onPhotoVisible=', start);
  const source = main.slice(start, end);
  assert.match(source, /void cacheCityCardThumbnail\(cover\.photo_path,cover\.url\)/);
  assert.doesNotMatch(source, /isWifiForPhotoPrefetch\(\)/);
  assert.match(main, /const original=originalKey!==':'\?await readCachedPhoto\(originalKey\):null/);
  assert.ok(main.indexOf('if(original)') < main.indexOf('if(!isWifiForPhotoPrefetch())return false'));
});

test('cards continuam com lazy loading, decodificação assíncrona e prioridade de viewport', () => {
  assert.match(list, /loading=\{isNearViewport \? "eager" : "lazy"\}/);
  assert.match(list, /decoding="async"/);
  assert.match(list, /fetchPriority=\{isNearViewport \? "high" : "auto"\}/);
  assert.match(list, /new IntersectionObserver/);
  assert.match(list, /record\.photosLoaded === true/);
  assert.match(list, /onPhotoVisible\(record, entity, onScreen \? 2 : 1\)/);
});

test('o cache de imagens mantém limites e limpeza por conta, sem cache público', () => {
  assert.match(main, /function cardPhotoCacheKey\(path,kind='thumb'\)/);
  assert.match(main, /userId\+':'+cityId\+':card-/);
  assert.match(main, /async function clearPhotoCache\(userId\)/);
  assert.match(main, /tx\.objectStore\('card_thumbnails'\)/);
  assert.doesNotMatch(main, /caches\.open\([^)]*photo/i);
  assert.doesNotMatch(main, /people-photos[^\n]{0,100}\.getPublicUrl/);
});
