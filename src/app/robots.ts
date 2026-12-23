import type { MetadataRoute } from 'next';
import { appUrl } from '@/server/mailer';

export const dynamic = 'force-dynamic';

/** Buscadores: só páginas públicas. Painel, administração, pedidos e APIs ficam fora. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', allow: ['/', '/loja/'], disallow: ['/dashboard', '/admin', '/pedido/', '/api/', '/imprimir', '/onboarding', '/assinar', '/aceitar-termos', '/conta', '/loja/*/finalizar', '/loja/*/privacidade'] }],
    sitemap: `${appUrl()}/sitemap.xml`,
  };
}
