import { getBrand } from '@/server/settings';
import { BRAND } from '@/lib/brand';

/**
 * App instalável (PWA) do painel: abre direto nos pedidos, em tela cheia, no celular, tablet ou computador.
 * Só as páginas do painel apontam para este manifesto (o cardápio público do cliente não vira o app da loja).
 */
export async function GET() {
  const brand = await getBrand();
  return Response.json({
    name: `${brand.nome} — Painel`,
    short_name: brand.nome.slice(0, 12),
    description: `${BRAND.slogan} Pedidos, PDV, caixa e gestão do seu estabelecimento.`,
    start_url: '/dashboard/pedidos',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: BRAND.cores.preto,
    theme_color: BRAND.cores.preto,
    lang: 'pt-BR',
    icons: [
      ...[72, 96, 128, 144, 152, 192, 384, 512].map(n => ({ src: `/icons/icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png', purpose: 'any' })),
      { src: '/icons/maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }, { headers: { 'Content-Type': 'application/manifest+json; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
}
