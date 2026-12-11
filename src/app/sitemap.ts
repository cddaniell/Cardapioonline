import type { MetadataRoute } from 'next';
import { withPlatform } from '@/server/db';
import { appUrl } from '@/server/mailer';

export const dynamic = 'force-dynamic';

/** Páginas do site e cardápios publicados (sem lojas de demonstração, suspensas ou apagadas). */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = appUrl();
  const site = ['', '/funcionalidades', '/precos', '/termos', '/privacidade'].map(p => ({ url: `${base}${p}` }));
  try {
    const stores = await withPlatform(tx => tx<{ slug: string; updated_at: Date }[]>`
      SELECT s.slug, s.updated_at FROM stores s JOIN tenants t ON t.id = s.tenant_id
      WHERE s.is_published AND NOT s.is_demo AND s.deleted_at IS NULL AND t.status = 'ativo' AND t.deleted_at IS NULL
      ORDER BY s.updated_at DESC LIMIT 5000`);
    return [...site, ...stores.map(s => ({ url: `${base}/loja/${s.slug}`, lastModified: s.updated_at }))];
  } catch {
    return site; // sem banco no build: só as páginas do site
  }
}
