const scope = new URL('.', self.registration.scope);
const base = scope.pathname;
const ONLINE_APP_URL = 'https://tncykeyra.github.io/cadastro-individuos-app/';
// Pré-cache de todas as capas dos cards para consulta offline.
// O download automático de miniaturas exige conexão Wi-Fi.
// A hidratação das capas também consulta o IndexedDB ao perder a conexão.
const CACHE = 'cadastro-app-shell-v220';
const CACHE_PREFIX = 'cadastro-app-shell-';
const CORE = [base, base + 'index.html', base + 'manifest.webmanifest', base + 'icon.svg'];

async function notifyMissingAsset(request) {
  const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const client of clients) client.postMessage({ type: 'OFFLINE_ASSET_MISSING', url: request.url });
}

function missingScriptResponse() {
  const target = JSON.stringify(ONLINE_APP_URL);
  const source = `(()=>{const target=${target};const openOnline=()=>{if(location.href!==target)location.replace(target)};if(navigator.onLine)openOnline();else addEventListener('online',openOnline,{once:true})})();`;
  return new Response(source, { status: 200, headers: { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-store' } });
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(CORE);
    const page = await cache.match(base + 'index.html');
    if (page) {
      const html = await page.text();
      const assets = [...html.matchAll(/(?:src|href)=["']([^"']+)["']/g)]
        .map(match => new URL(match[1], self.registration.scope))
        .filter(url => url.origin === self.location.origin && url.pathname.startsWith(base) && !CORE.includes(url.pathname))
        .map(url => url.href);
      await Promise.allSettled(assets.map(async url => {
        const response = await fetch(url, { cache: 'reload' });
        if (response.ok) await cache.put(url, response.clone());
      }));
    }
    // O manifesto do Vite lista também os módulos carregados por importação dinâmica.
    // Pré-armazenar esses arquivos evita falhas ao abrir fichas e módulos pela primeira vez offline.
    try {
      const manifestUrl = new URL('build-manifest.json', self.registration.scope);
      const manifestResponse = await fetch(manifestUrl, { cache: 'reload' });
      if (manifestResponse.ok) {
        const manifest = await manifestResponse.json();
        const buildAssets = new Set();
        for (const entry of Object.values(manifest)) {
          if (entry.file) buildAssets.add(entry.file);
          for (const file of [...(entry.css || []), ...(entry.assets || [])]) buildAssets.add(file);
        }
        await Promise.allSettled([...buildAssets].map(async file => {
          const assetUrl = new URL(file, self.registration.scope);
          if (assetUrl.origin !== self.location.origin || !assetUrl.pathname.startsWith(base)) return;
          const response = await fetch(assetUrl, { cache: 'reload' });
          if (response.ok) await cache.put(assetUrl.href, response.clone());
        }));
      }
    } catch (error) {
      console.warn('Não foi possível pré-carregar todos os módulos do aplicativo.', error);
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key=>key.startsWith(CACHE_PREFIX)&&key!==CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.startsWith(base)) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const isNavigation = request.mode === 'navigate' || request.destination === 'document';
    // Arquivos com hash no nome são imutáveis e podem ser servidos direto do cache.
    const isImmutableAsset = url.pathname.startsWith(base + 'assets/') && /[.-][a-f0-9]{8,}\\./i.test(url.pathname);
    if (isImmutableAsset) {
      const cached = await cache.match(request);
      if (cached) return cached;
    }
    try {
      const controller = new AbortController();
      const timeoutMs = isNavigation ? 1800 : isImmutableAsset ? 3000 : 2500;
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
      let response;
      try {
        response = await fetch(request, { signal: controller.signal });
      } finally {
        clearTimeout(timeoutId);
      }
      if (response.ok) {
        await cache.put(request, response.clone());
        return response;
      }
      if (response.status === 404) {
        await notifyMissingAsset(request);
        if (isNavigation) return Response.redirect(ONLINE_APP_URL, 302);
        if (request.destination === 'script' || request.destination === 'worker') return missingScriptResponse();
      }
      return response;
    } catch {
      const cached = await cache.match(request);
      if (cached) return cached;
      if (isNavigation) {
        const shell = await cache.match(base + 'index.html');
        if (shell) return shell;
        return Response.redirect(ONLINE_APP_URL, 302);
      }
      await notifyMissingAsset(request);
      if (request.destination === 'script' || request.destination === 'worker') return missingScriptResponse();
      return new Response('Recurso não disponível offline. A versão online será aberta quando a conexão retornar.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }
      });
    }
  })());
});
