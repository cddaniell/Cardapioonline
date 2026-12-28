/*
 * Service worker da NextMenu (PWA).
 * - Arquivos estáticos do Next (/_next/static, ícones): guardados no aparelho (cache-first). São públicos e versionados.
 * - Páginas: sempre da internet. Sem internet, mostra a página /offline guardada.
 * - Nada de dados de pedidos, clientes ou do painel é guardado pelo service worker (privacidade).
 *   A fila de vendas do PDV sem internet fica no próprio PDV (localStorage do aparelho) e é enviada ao voltar.
 */
const VERSION = 'v4';
const STATIC = `estaticos-${VERSION}`;
const SHELL = `base-${VERSION}`;
// Um HTML independente evita que o roteador do Next hidrate a página offline
// como se ela fosse a rota que o navegador tentou abrir.
const OFFLINE_URL = '/offline.html';

self.addEventListener('install', event => {
  event.waitUntil(caches.open(SHELL).then(c => c.addAll([OFFLINE_URL, '/icons/icon-192.png'])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (/^(estaticos|base)-v\d+$/.test(key) && key !== STATIC && key !== SHELL) await caches.delete(key);
    }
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
    event.respondWith(fetch(req).catch(async () => (await (await caches.open(SHELL)).match(OFFLINE_URL)) ?? new Response('Sem internet', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })));
  }
});

// Avisos no celular da equipe (cliente pediu atendente ou escreveu com o robô pausado).
// O conteúdo vem cifrado do servidor; nada é guardado aqui.
self.addEventListener('push', event => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { d = { title: 'NextMenu', body: event.data ? event.data.text() : '' }; }
  const title = d.title || 'NextMenu';
  event.waitUntil(self.registration.showNotification(title, {
    body: d.body || 'Você tem uma mensagem nova.',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: d.tag || 'nextmenu',
    renotify: true,
    data: { url: typeof d.url === 'string' && d.url.startsWith('/') ? d.url : '/dashboard/atendimento' },
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || '/dashboard/atendimento', self.location.origin).href;
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) {
      if (new URL(c.url).origin === self.location.origin && 'focus' in c) {
        await c.focus();
        if ('navigate' in c) await c.navigate(url).catch(() => {});
        return;
      }
    }
    await self.clients.openWindow(url);
  })());
});
