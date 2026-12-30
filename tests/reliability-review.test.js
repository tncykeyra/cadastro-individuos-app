import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [worker, updater, vite, androidWorkflow, previewWorkflow] = await Promise.all([
  readFile(new URL('../public/sw.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/native-updater.js', import.meta.url), 'utf8'),
  readFile(new URL('../vite.config.js', import.meta.url), 'utf8'),
  readFile(new URL('../.github/workflows/build-android.yml', import.meta.url), 'utf8'),
  readFile(new URL('../.github/workflows/preview-pwa.yml', import.meta.url), 'utf8')
]);

test('Service Worker mantém isolamento dos caches de outros aplicativos', () => {
  assert.match(worker, /CACHE_PREFIX = 'cadastro-app-shell-'/);
  assert.match(worker, /keys\.filter\(key=>key\.startsWith\(CACHE_PREFIX\)&&key!==CACHE\)/);
  assert.match(worker, /build-manifest\.json/);
  assert.match(worker, /Object\.values\(manifest\)/);
});

test('atualizador do APK não marca uma versão como instalada apenas por iniciar o download', () => {
  assert.match(updater, /PENDING_VERSION_KEY/);
  assert.doesNotMatch(updater, /LAST_ACCEPTED_VERSION_KEY/);
  const download = updater.indexOf('await AppUpdater.downloadAndInstall({ url: assetUrl })');
  const pending = updater.indexOf('localStorage.setItem(PENDING_VERSION_KEY, match[1])');
  assert.ok(download >= 0 && pending > download);
  assert.match(updater, /compareVersions\(APP_VERSION, pendingVersion\) >= 0/);
  assert.match(updater, /localStorage\.removeItem\(PENDING_VERSION_KEY\)/);
});

test('canal de APK de revisão foi desativado e versões antigas são removidas na publicação principal', () => {
  assert.doesNotMatch(androidWorkflow, /review\/stability-pwa-apk\n/);
  assert.doesNotMatch(androidWorkflow, /br\.com\.cadastrocriminal\.app\.preview/);
  assert.doesNotMatch(androidWorkflow, /name: Isolar APK de revisão/);
  assert.doesNotMatch(androidWorkflow, /name: Publicar versão de revisão/);
  assert.doesNotMatch(androidWorkflow, /VITE_PREVIEW_BUILD/);
  assert.match(androidWorkflow, /name: Definir nome do APK principal/);
  assert.match(androidWorkflow, /name: Remover versões antigas do canal de revisão/);
  assert.match(androidWorkflow, /gh release delete/);
  assert.match(androidWorkflow, /git\/refs\/heads\/review\/stability-pwa-apk/);
  assert.match(androidWorkflow, /tag_name: v\$\{\{ steps\.app_version\.outputs\.version \}\}/);
});

test('plugins Android personalizados são registrados antes da inicialização da Bridge', () => {
  const start = androidWorkflow.indexOf('Garantir registro dos plugins nativos antes da Bridge');
  const end = androidWorkflow.indexOf('Configurar retorno seguro do login Google', start);
  const section = androidWorkflow.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.ok(section.indexOf('registerPlugin(PatrolBackgroundPlugin.class)') < section.indexOf('super.onCreate(savedInstanceState)'));
  assert.ok(section.indexOf('registerPlugin(AppUpdaterPlugin.class)') < section.indexOf('super.onCreate(savedInstanceState)'));
});

test('PWA de revisão gera artefato isolado e solicita publicação sem substituir a raiz', () => {
  assert.match(vite, /VITE_BASE_PATH/);
  assert.match(previewWorkflow, /VITE_BASE_PATH: '\/cadastro-individuos-app\/review\/'/);
  assert.match(previewWorkflow, /public\/manifest\.webmanifest/);
  assert.match(previewWorkflow, /cadastro-criminal-pwa-preview/);
  assert.match(previewWorkflow, /upload-artifact@v4/);
  assert.ok(previewWorkflow.includes('GH_TOKEN: ${{ github.token }}'));
  assert.match(previewWorkflow, /gh workflow run deploy-review-preview\.yml --ref main/);
});

const mainSource = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');

test('paginação solicita explicitamente as fotos da página seguinte no Android', () => {
  assert.match(mainSource, /if\(state\.listPage>0\)\s*\{\s*for\(const record of visible\)listProps\.onPhotoVisible\(record,entity,2\);\s*\}/);
  assert.match(mainSource, /async function galleryPhotosForRecords/);
  assert.match(mainSource, /record\.photosLoaded=true/);
});

test('APK exibe URLs assinadas do Supabase sem aguardar baixar o arquivo completo', () => {
  const start = mainSource.indexOf('async function galleryPhotoUrls(paths,{thumbnail=false}={})');
  const end = mainSource.indexOf('async function galleryCardPhotoUrls(paths)', start);
  const resolver = mainSource.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(resolver, /urls\.set\(path,url\);photoUrls\.set\(key,url\);photoUrlExpiresAt\.set/);
  assert.match(resolver, /cacheCityCardThumbnail\(path,url\)/);
  assert.doesNotMatch(resolver, /const response=await fetch\(url,\{cache:'no-store'\}\)/);
});



test('nova versão invalida o cache offline antigo e força atualização do Service Worker', () => {
  assert.match(worker, /CACHE = 'cadastro-app-shell-v257'/);
  assert.match(mainSource, /sw\.js\?v=199/);
});
