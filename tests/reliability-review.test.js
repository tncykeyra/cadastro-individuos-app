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

test('APK de revisão possui identificador separado e não substitui o aplicativo principal', () => {
  assert.match(androidWorkflow, /review\/stability-pwa-apk/);
  assert.match(androidWorkflow, /br\.com\.cadastrocriminal\.app\.preview/);
  assert.match(androidWorkflow, /cadastro-criminal-preview-/);
  assert.match(androidWorkflow, /VITE_PREVIEW_BUILD/);
});

test('plugins Android personalizados são registrados antes da inicialização da Bridge', () => {
  const start = androidWorkflow.indexOf('Garantir registro dos plugins nativos antes da Bridge');
  const end = androidWorkflow.indexOf('Configurar retorno seguro do login Google', start);
  const section = androidWorkflow.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.ok(section.indexOf('registerPlugin(PatrolBackgroundPlugin.class)') < section.indexOf('super.onCreate(savedInstanceState)'));
  assert.ok(section.indexOf('registerPlugin(AppUpdaterPlugin.class)') < section.indexOf('super.onCreate(savedInstanceState)'));
});

test('PWA de revisão usa base e manifesto próprios, preservando a raiz de produção', () => {
  assert.match(vite, /VITE_BASE_PATH/);
  assert.match(previewWorkflow, /VITE_BASE_PATH: '\/cadastro-individuos-app\/review\/'/);
  assert.match(previewWorkflow, /public\/manifest\.webmanifest/);
  assert.match(previewWorkflow, /site\/review/);
  assert.match(previewWorkflow, /ref: main/);
  assert.match(previewWorkflow, /cp -R production\\/dist\\/\\. site\\//);
  assert.match(previewWorkflow, /test -s site\/index\.html/);
  assert.match(previewWorkflow, /test -s site\/review\/index\.html/);
});
