import { getBrand } from '@/server/settings';

/**
 * App instalável (PWA) do painel: abre direto nos pedidos, em tela cheia, no celular, tablet ou computador.
 * Só as páginas do painel apontam para este manifesto (o cardápio público do cliente não vira o app da loja).
 */
export async function GET() {
  const brand = await getBrand();
  return Response.json({
    name: `${brand.nome} — Painel`,
    short_name: brand.nome.slice(0, 12),
    description: 'Pedidos, PDV, caixa e gestão do seu estabelecimento.',
    start_url: '/dashboard/pedidos',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: '#fafaf9',
    theme_color: '#c2410c',
    lang: 'pt-BR',
    icons: [
      { src: '/img/icone-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/img/icone-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/img/icone-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }, { headers: { 'Content-Type': 'application/manifest+json; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
}
