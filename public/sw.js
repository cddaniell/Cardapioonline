/*
 * Service worker do Cardápio Online (PWA).
 * - Arquivos estáticos do Next (/_next/static, ícones): guardados no aparelho (cache-first). São públicos e versionados.
 * - Páginas: sempre da internet. Sem internet, mostra a página /offline guardada.
 * - Nada de dados de pedidos, clientes ou do painel é guardado pelo service worker (privacidade).
 *   A fila de vendas do PDV sem internet fica no próprio PDV (localStorage do aparelho) e é enviada ao voltar.
 */
const VERSION = 'v1';
const STATIC = `estaticos-${VERSION}`;
const SHELL = `base-${VERSION}`;
const OFFLINE_URL = '/offline';

self.addEventListener('install', event => {
  event.waitUntil(caches.open(SHELL).then(c => c.addAll([OFFLINE_URL, '/img/icone-192.png'])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== STATIC && k !== SHELL) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/img/')) {
    event.respondWith((async () => {
      const cache = await caches.open(STATIC);
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone());
      return res;
    })());
    return;
  }

  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).catch(async () => (await caches.match(OFFLINE_URL)) ?? new Response('Sem internet', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })));
  }
});
