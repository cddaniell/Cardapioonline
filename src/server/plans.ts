import 'server-only';
import { withPlatform } from './db';
import type { Feature } from './authz/catalog';

export interface PublicPlan { code: string; name: string; description: string; monthly_price_cents: number | null; features: Partial<Record<Feature, { enabled: boolean; limit: number | null }>> }

/** Planos públicos e ativos, como configurados no banco. */
export async function publicPlans(): Promise<PublicPlan[]> {
  if (!process.env.DATABASE_URL) return [];
  return withPlatform(async tx => {
    const plans = await tx`SELECT id, code, name, description, monthly_price_cents FROM plans WHERE is_public AND is_active ORDER BY sort_order`;
    const feats = await tx`SELECT plan_id, feature_key, enabled, limit_value FROM plan_features`;
    return plans.map(p => ({
      code: p.code, name: p.name, description: p.description,
      monthly_price_cents: p.monthly_price_cents == null ? null : Number(p.monthly_price_cents),
      features: Object.fromEntries(feats.filter(f => f.plan_id === p.id).map(f => [f.feature_key, { enabled: f.enabled, limit: f.limit_value }])),
    }));
  });
}

export async function demoStoreSlug(): Promise<string | null> {
  if (!process.env.DATABASE_URL) return null;
  const [row] = await withPlatform(tx => tx`
    SELECT s.slug FROM platform_settings ps JOIN stores s ON s.slug = ps.value->>'slug' AND s.is_published
    WHERE ps.key = 'loja_demonstracao'`);
  return row?.slug ?? null;
}
