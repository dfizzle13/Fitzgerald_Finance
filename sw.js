// Keep only a public, self-contained error screen. Household data and app HTML
// always come from the live server, even after a Home Screen installation.
const CACHE = 'fitzgerald-finance-shell-v61';
const root = new URL(self.registration.scope);
const fallback = new URL('PWA/offline.html', root).href;

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const response = await fetch(fallback, {cache:'reload', headers:{'ngrok-skip-browser-warning':'1'}});
    if (!response.ok || !(await response.clone().text()).includes('name="finance-offline"')) {
      throw Error('Finance offline screen unavailable');
    }
    await (await caches.open(CACHE)).put(fallback, response);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('fitzgerald-finance-shell-') && key !== CACHE)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || request.mode !== 'navigate' || url.origin !== root.origin ||
      ![root.pathname, root.pathname + 'index.html'].includes(url.pathname)) return;
  event.respondWith((async () => {
    try {
      const headers = new Headers(request.headers);
      headers.set('ngrok-skip-browser-warning', '1');
      const response = await fetch(request, {headers, cache:'no-store'});
      if (response.ok) return response;
    } catch { /* Offline or the tunnel is down. */ }
    return (await caches.match(fallback, {cacheName:CACHE})) ||
      new Response('Finance is offline. Reopen the app when connected.', {status:503});
  })());
});
