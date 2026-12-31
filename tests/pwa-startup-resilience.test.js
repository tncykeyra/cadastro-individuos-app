import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (path) => fs.readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('PWA usa escopo e start_url do GitHub Pages e ícones publicados', () => {
  const manifest = JSON.parse(read('manifest.webmanifest'));
  assert.equal(manifest.start_url, '/cadastro-individuos-app/');
  assert.equal(manifest.scope, '/cadastro-individuos-app/');
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.icons.some(icon => icon.src.includes('/cadastro-individuos-app/icon.svg')));
  assert.ok(manifest.icons.some(icon => icon.src.includes('/cadastro-individuos-app/icon-maskable.svg')));
});

test('service worker usa cache versionado e ativa imediatamente sem cache antigo', () => {
  const sw = read('public/sw.js');
  assert.match(sw, /cadastro-app-shell-v259/);
  assert.match(sw, /self\.skipWaiting\(\)/);
  assert.match(sw, /self\.clients\.claim\(\)/);
  assert.match(sw, /keys\.filter\(key=>key.startsWith\(CACHE_PREFIX\).*key!==CACHE\)/);
  assert.match(sw, /isNavigation \? 12000 : 9000/);
});

test('recuperação de asset ausente limpa somente cache do shell e preserva autenticação', () => {
  const main = read('src/main.js');
  assert.match(main, /OFFLINE_ASSET_MISSING/);
  assert.match(main, /key\.startsWith\('cadastro-app-shell-'\)/);
  assert.match(main, /cadastro-pwa-recovery-v259/);
  assert.doesNotMatch(main, /localStorage\.clear\(\)/);
  assert.doesNotMatch(main, /supabase\.auth\.signOut\(/);
});

test('HTML oferece recuperação visível em inicialização travada', () => {
  const html = read('index.html');
  assert.match(html, /appBootFailure/);
  assert.match(html, /appBootRetry/);
  assert.match(html, /45000/);
});
