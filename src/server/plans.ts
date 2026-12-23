import 'server-only';
import { withPlatform } from './db';
import { demoStoreSlug as flaggedDemoSlug } from './activation/service';
/**
 * Cardápio de exemplo do site: a loja marcada como demonstração no admin (Etapa 7, não recebe pedidos);
 * na falta dela, a loja indicada na configuração antiga `loja_demonstracao`.
 */
export async function demoStoreSlug(): Promise<string | null> {
  if (!process.env.DATABASE_URL) return null;
  return withPlatform(async tx => {
    const flagged = await flaggedDemoSlug(tx);
    if (flagged) return flagged;
    const [row] = await tx`
      SELECT s.slug FROM platform_settings ps JOIN stores s ON s.slug = ps.value->>'slug' AND s.is_published
      WHERE ps.key = 'loja_demonstracao'`;
    return (row?.slug as string | undefined) ?? null;
  });
}
