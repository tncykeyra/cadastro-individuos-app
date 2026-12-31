const scope = new URL('.', self.registration.scope);
const base = scope.pathname;
const CACHE = 'cadastro-app-shell-v259';
const CACHE_PREFIX = 'cadastro-app-shell-';
const CORE = [base, base + 'index.html', base + 'manifest.webmanifest', base + 'icon.svg'];
const timeoutFetch = async (request, timeoutMs = 10000) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try { return await fetch(request, { cache: 'reload', signal: controller.signal }); }
  finally { clearTimeout(timer); }
};
async function notifyMissingAsset(request) {
  const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const client of clients) client.postMessage({ type: 'OFFLINE_ASSET_MISSING', url: request.url, cacheVersion: CACHE });
}
async function precache(url) {
  try {
    const response = await timeoutFetch(url, 12000);
    if (response.ok) {
      const cache = await caches.open(CACHE);
      await cache.put(url, response.clone());
    }
  } catch (error) {
    console.warn('Pré-cache indisponível para', url, error);
  }
}
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // A instalação do worker não deve falhar por um único recurso lento ou ausente.
    await Promise.allSettled(CORE.map(url => precache(url)));
    const manifestUrl = new URL('build-manifest.json', self.registration.scope);
    try {
      const response = await timeoutFetch(manifestUrl, 12000);
      if (response.ok) {
        const manifest = await response.json();
        const assets = new Set();
        for (const entry of Object.values(manifest)) {
          if (entry.file) assets.add(entry.file);
          for (const file of [...(entry.css || []), ...(entry.assets || [])]) assets.add(file);
        }
        await Promise.allSettled([...assets].map(file => {
          const url = new URL(file, self.registration.scope);
          return url.origin === self.location.origin && url.pathname.startsWith(base) ? precache(url.href) : Promise.resolve();
        }));
      }
    } catch (error) {
      console.warn('Manifesto de compilação indisponível; o PWA usará carregamento online.', error);
    }
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE).map(key => caches.delete(key)));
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
    const isAppAsset = url.pathname.startsWith(base + 'assets/');
    try {
      // Rede primeiro para HTML e módulos; cache é fallback, evitando HTML antigo apontar
      // para chunks removidos em um deploy mais recente.
      const response = await timeoutFetch(request, isNavigation ? 12000 : 9000);
      if (response.ok) {
        await cache.put(request, response.clone());
        return response;
      }
      if (response.status === 404 && isAppAsset) {
        await notifyMissingAsset(request);
        return new Response('Recurso atualizado. Recarregando o Cadastro Criminal…', {
          status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }
        });
      }
      if (isNavigation) {
        const fallback = await cache.match(base + 'index.html') || await cache.match(base);
        if (fallback) return fallback;
      } else {
        const fallback = await cache.match(request);
        if (fallback) return fallback;
      }
      return response;
    } catch (error) {
      const fallback = isNavigation
        ? (await cache.match(base + 'index.html') || await cache.match(base))
        : await cache.match(request);
      if (fallback) return fallback;
      if (isAppAsset) await notifyMissingAsset(request);
      if (isNavigation) return new Response(
        '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Cadastro Criminal</title><body style="font:16px system-ui;padding:2rem;color:#30383c"><h2>Não foi possível abrir o Cadastro Criminal</h2><p>Verifique a conexão e tente novamente.</p><button onclick="location.reload()">Recarregar</button></body></html>',
        { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }
      );
      return new Response('Recurso indisponível. Tente recarregar o aplicativo.', {
        status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }
      });
    }
  })());
});
