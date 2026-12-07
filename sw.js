const scope = new URL('.', self.registration.scope);
const base = scope.pathname;
const ONLINE_APP_URL = 'https://tncykeyra.github.io/cadastro-individuos-app/';
const CACHE_PREFIX = 'cadastro-app-shell-';
const CACHE = CACHE_PREFIX + 'v204';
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

async function precacheBuildModules(cache) {
  // O manifesto do Vite inclui também módulos carregados dinamicamente.
  try {
    const response = await fetch(base + 'build-manifest.json', { cache: 'no-store' });
    if (!response.ok) return;
    const manifest = await response.json();
    const files = new Set();
    const visited = new Set();
    const visit = key => {
      if (visited.has(key)) return;
      visited.add(key);
      const entry = manifest[key];
      if (!entry) return;
      if (entry.file) files.add(entry.file);
      for (const asset of entry.css || []) files.add(asset);
      for (const asset of entry.assets || []) files.add(asset);
      for (const imported of [...(entry.imports || []), ...(entry.dynamicImports || [])]) visit(imported);
    };
    for (const [key, entry] of Object.entries(manifest)) if (entry.isEntry) visit(key);
    await Promise.allSettled([...files].map(async file => {
      const url = new URL(file, self.registration.scope);
      if (url.origin !== self.location.origin || !url.pathname.startsWith(base)) return;
      const asset = await fetch(url.href, { cache: 'reload' });
      if (asset.ok) await cache.put(url.href, asset.clone());
    }));
  } catch (error) {
    console.warn('Precache dos módulos dinâmicos não concluído:', error);
  }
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
    await precacheBuildModules(cache);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    // Remove somente caches antigos deste aplicativo.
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
    try {
      const response = await fetch(request);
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
      const cached = await caches.match(request);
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
