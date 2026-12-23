import { withPlatform } from '@/server/db';
import { loadStorefront } from '@/server/storefront/service';
import { SLUG_PATTERN } from '@/lib/slug';

/**
 * Cardápio instalável de UMA loja: o cliente adiciona à tela inicial e abre direto no cardápio,
 * com o nome, a cor e a logo da loja. O escopo fica preso a /loja/<slug>, então não vira o painel
 * nem outra loja. Só lojas publicadas (sem prévia).
 */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const store = SLUG_PATTERN.test(slug) ? await withPlatform(tx => loadStorefront(tx, slug, null)) : null;
  if (!store || store.preview) return new Response('Não encontrado', { status: 404 });
  const base = `/loja/${store.slug}`;
  // logoUrl já é a versão grande (512×512, quadrada).
  const icons = store.logoUrl ? [{ src: store.logoUrl, sizes: '512x512', type: 'image/webp', purpose: 'any' }] : [];
  return Response.json({
    id: base,
    name: store.name,
    short_name: store.name.slice(0, 12),
    description: store.description || `Cardápio e pedidos de ${store.name}.`,
    start_url: base,
    scope: `${base}/`,
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#fafaf9',
    theme_color: store.primaryColor,
    lang: 'pt-BR',
    icons: [
      ...icons,
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
  }, { headers: { 'Content-Type': 'application/manifest+json; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
}
