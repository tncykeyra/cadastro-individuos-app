import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [main, list, edgeFunction, styles, thumbnailHelper] = await Promise.all([
  readFile(new URL('../src/main.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/react/RecordsList.jsx', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/functions/backup-drive/index.ts', import.meta.url), 'utf8'),
  readFile(new URL('../src/react/RecordsList.jsx.css', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/functions/_shared/drive-thumbnail.js', import.meta.url), 'utf8'),
]);

test('miniaturas de cards têm resolução para cards de até 290 CSS px em telas de alta densidade', () => {
  assert.match(main, /CARD_THUMBNAIL_MAX_EDGE\s*=\s*960/);
  assert.match(main, /CARD_THUMBNAIL_WEBP_QUALITY\s*=\s*\.82/);
  assert.match(main, /imageSmoothingQuality='high'/);
  assert.match(main, /convertToBlob\(\{type:'image\/webp',quality:CARD_THUMBNAIL_WEBP_QUALITY\}\)/);
  assert.match(styles, /\.react-record-card-media img\{[^}]*object-fit:cover/);
  assert.match(styles, /\.react-record-card\.is-person \.react-record-card-media\{[^}]*max-height:290px/);
  assert.doesNotMatch(styles, /\.react-record-card-media img\{[^}]*filter:\s*blur/);
});

test('a geração da miniatura de upload é local, reduz a imagem e não altera o original enviado ao Drive', () => {
  assert.match(main, /async function createDriveCardThumbnailUpload\(file\)/);
  assert.match(main, /createImageBitmap\(file\)/);
  assert.match(main, /CARD_THUMBNAIL_MAX_EDGE/);
  assert.match(main, /canvas\.toBlob\([\s\S]*?image\/webp/);
  assert.match(main, /form\.set\('file',file,file\.name\|\|'foto'\)/);
  assert.match(main, /form\.set\('thumbnail',thumbnail,'card-thumbnail\.webp'\)/);
  assert.match(edgeFunction, /const cardThumbnail = form\.get\("thumbnail"\)/);
  assert.match(edgeFunction, /cardThumbnail\.size <= 2 \* 1024 \* 1024/);
  assert.match(edgeFunction, /uploadDriveFile\([\s\S]*?cadastro-card-thumbnail-/);
});

test('a cópia de miniatura é armazenada no Google Drive e vinculada ao original por appProperties privadas', () => {
  assert.match(edgeFunction, /cadastroCardThumbnailOf: fileId/);
  assert.match(edgeFunction, /cadastroCardThumbnailId: thumbnailFileId/);
  assert.match(edgeFunction, /cadastroCardThumbnailVersion: "2"/);
  assert.match(edgeFunction, /method: "PATCH"/);
  assert.match(thumbnailHelper, /thumbnailMetadata\?\.appProperties\?\.cadastroCardThumbnailOf/);
  assert.match(thumbnailHelper, /encodeURIComponent\(customThumbnailId\)[\s\S]*?\?alt=media/);
  assert.match(thumbnailHelper, /getDriveThumbnailCandidates/);
  assert.doesNotMatch(edgeFunction, /people-photos[^\n]{0,100}\.getPublicUrl/);
});

test('cards usam a rota autenticada thumb=1; falhas não recuam para o original', () => {
  assert.match(main, /async function galleryPhotoUrls\(paths,\{thumbnail=false\}=\{\}\)/);
  assert.match(main, /const variant=thumbnail\?'&thumb=1':''/);
  assert.match(main, /const originals=await galleryPhotoUrls\(missing,\{thumbnail:true\}\)/);
  const driveStart = main.indexOf('for(let offset=0;offset<drivePending.length;offset+=6)');
  const driveEnd = main.indexOf('const batches=[]', driveStart);
  const driveBlock = main.slice(driveStart, driveEnd);
  assert.ok(driveStart >= 0 && driveEnd > driveStart);
  assert.match(driveBlock, /fetch\(DRIVE_FUNCTION_URL\+'\/photo\?id='/);
  assert.match(driveBlock, /const variant=thumbnail\?'&thumb=1':''/);
  assert.doesNotMatch(driveBlock, /urls\.set\(path,url\)/);
  assert.match(edgeFunction, /fetchPrivateDriveCardThumbnail\(\{ fileId, accessToken, driveFetch \}\)/);
  assert.match(edgeFunction, /Miniatura não disponível\./);
  const routeStart = edgeFunction.indexOf('if (route === "photo" && request.method === "GET")');
  const routeEnd = edgeFunction.indexOf('if (route === "upload"', routeStart);
  const route = edgeFunction.slice(routeStart, routeEnd);
  const authorization = route.indexOf('if (!allowed) return response({ error: "Foto não disponível para este usuário." }, 403, origin)');
  const thumbnail = route.indexOf('fetchPrivateDriveCardThumbnail');
  const original = route.indexOf('?alt=media');
  assert.ok(authorization >= 0 && thumbnail > authorization);
  assert.ok(original > thumbnail);
  assert.match(route, /Cache-Control": "private, no-store"/);
  assert.match(route, /X-Photo-Variant": "thumbnail"/);
});

test('fichas continuam solicitando a rota original, separada da variante thumb=1', () => {
  assert.match(main, /async function galleryPhotos\(entity,record\)/);
  const detailStart = main.indexOf('async function galleryPhotos(entity,record)');
  const detailEnd = main.indexOf('function parsePhotoCrop', detailStart);
  const detail = main.slice(detailStart, detailEnd);
  assert.match(detail, /galleryPhotoUrls\(normalized\.map\(photo=>photo\.photo_path\)\)/);
  assert.match(main, /const variant=thumbnail\?'&thumb=1':''/);
  assert.match(edgeFunction, /const file = await driveFetch\([\s\S]*?\?alt=media/);
});

test('fotos legadas no Supabase Storage continuam acessíveis por URLs assinadas e miniaturas locais', () => {
  assert.match(main, /state\.client\.storage\.from\('people-photos'\)\.createSignedUrls\(batch,3600\)/);
  assert.match(main, /createSignedUrl\(path,3600\)/);
  assert.match(main, /const blob=thumbnail\?await makeCardThumbnail\(receivedBlob\):receivedBlob/);
  assert.match(main, /people-photos/);
  assert.doesNotMatch(main, /getPublicUrl\(/);
});

test('cache de miniaturas é privado, segregado por usuário/cidade e invalida a resolução antiga', () => {
  assert.match(main, /function cardPhotoCacheKey\(path,kind='thumb'\)/);
  assert.match(main, /versionedKind=kind==='thumb'\?'thumb-v2':kind/);
  assert.ok(main.includes("return userId&&cityId&&path?userId+':'+cityId+':card-'+versionedKind+':'+String(path):''"));
  assert.match(main, /writeCachedPhoto\(key,blob,'card_thumbnails'\)/);
  assert.match(main, /async function resolveCachedCardPhoto\(path,url\)/);
  assert.match(main, /async function clearPhotoCache\(userId\)/);
  assert.match(main, /tx\.objectStore\('card_thumbnails'\)/);
  assert.doesNotMatch(main, /caches\.open\([^)]*photo/i);
});

test('cache offline reaproveita miniaturas sem transferir o original quando a rede está desligada', () => {
  assert.match(main, /if\(!navigator\.onLine\)[\s\S]*?readCachedPhoto\(cardKey,'card_thumbnails'\)/);
  assert.ok(main.includes("const originalKey=String(state.session?.user?.id||'')+':'+String(path),original=originalKey!==':'?await readCachedPhoto(originalKey):null"));
  assert.ok(main.indexOf('if(original)') < main.indexOf('if(!isWifiForPhotoPrefetch())return false'));
});

test('cache v1 continua disponível offline sem gravar a miniatura antiga no cache v2', () => {
  assert.match(main, /legacyCardThumbnailUrls=new Set\(\)/);
  assert.ok(main.includes("const legacyKey=userId+':'+String(state.activeCityId||'')+':card-thumb:'+String(path);"));
  assert.match(main, /legacyCardThumbnailUrls\.has\(current\)&&navigator\.onLine/);
  assert.match(main, /legacyCardThumbnailUrls\.add\(objectUrl\)/);
  assert.match(main, /!legacyCardThumbnailUrls\.has\(image\.currentSrc\|\|image\.src\)/);
  assert.match(main, /legacyCardThumbnailUrls\.delete\(url\)/);
});

test('cards mantêm lazy loading, decodificação assíncrona, observer e prioridade de viewport', () => {
  assert.match(list, /loading=\{isNearViewport \? "eager" : "lazy"\}/);
  assert.match(list, /decoding="async"/);
  assert.match(list, /fetchPriority=\{isNearViewport \? "high" : "auto"\}/);
  assert.match(list, /new IntersectionObserver/);
  assert.match(list, /record\.photosLoaded === true/);
  assert.match(list, /onPhotoVisible\(record, entity, onScreen \? 2 : 1\)/);
  assert.match(list, /onPhotoLoaded\?\.\(record, entity, cover\.photo_path, event\.currentTarget\)/);
});
