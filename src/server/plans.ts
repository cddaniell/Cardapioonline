import 'server-only';
import { withPlatform } from './db';
import { defaultProfile } from './billing/service';
import { describeProfile, type CommissionProfile } from './billing/commission';

export interface PublicPricing { description: string; profile: CommissionProfile }

/** Taxa padrão da plataforma, para o site. null enquanto não houver perfil padrão. */
export async function publicPricing(): Promise<PublicPricing | null> {
  if (!process.env.DATABASE_URL) return null;
  const p = await withPlatform(defaultProfile);
  return p ? { description: describeProfile(p), profile: p } : null;
}

export async function demoStoreSlug(): Promise<string | null> {
  if (!process.env.DATABASE_URL) return null;
  const [row] = await withPlatform(tx => tx`
    SELECT s.slug FROM platform_settings ps JOIN stores s ON s.slug = ps.value->>'slug' AND s.is_published
    WHERE ps.key = 'loja_demonstracao'`);
  return row?.slug ?? null;
}
