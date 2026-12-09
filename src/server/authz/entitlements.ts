import type { Tx } from '../db';
import { AppError } from '../errors';
import type { Feature } from './catalog';

export const GRACE_DAYS = 7;

export type SubscriptionStatus = 'teste' | 'ativa' | 'inadimplente' | 'cancelada' | 'cortesia';

export interface Entitlements {
  planCode: string;
  planName: string;
  status: SubscriptionStatus | 'sem_assinatura';
  /** true quando a assinatura venceu além da carência: só a área de assinatura fica liberada. */
  restricted: boolean;
  features: Map<Feature, { enabled: boolean; limit: number | null }>;
}

/**
 * Regra de assinatura (docs/REGRAS-DE-NEGOCIO.md §Assinaturas):
 * - teste: vale até trial_ends_at; depois, restrito.
 * - inadimplente: carência de GRACE_DAYS após current_period_end; depois, restrito.
 * - cancelada ou ausente: pacote completo.
 * Não há planos de mensalidade: todos têm o pacote 'completo'. O mecanismo de recursos
 * continua para bloquear tudo em caso de inadimplência e para liberar recursos beta.
 */
export function isRestricted(status: string, trialEndsAt: Date | null, periodEnd: Date | null, now = new Date()): boolean {
  if (status === 'teste') return !!trialEndsAt && trialEndsAt < now;
  if (status === 'inadimplente') {
    if (!periodEnd) return true;
    return periodEnd.getTime() + GRACE_DAYS * 86_400_000 < now.getTime();
  }
  return false;
}

export async function loadEntitlements(tx: Tx, tenantId: string): Promise<Entitlements> {
  const [sub] = await tx`
    SELECT s.status, s.trial_ends_at, s.current_period_end, p.id AS plan_id, p.code, p.name
    FROM subscriptions s JOIN plans p ON p.id = s.plan_id
    WHERE s.tenant_id = ${tenantId} AND s.status <> 'cancelada'`;
  const plan = sub ?? (await tx`SELECT id AS plan_id, code, name FROM plans WHERE code = 'completo'`)[0];
  const rows = await tx`SELECT feature_key, enabled, limit_value FROM plan_features WHERE plan_id = ${plan.plan_id}`;
  return {
    planCode: plan.code,
    planName: plan.name,
    status: sub?.status ?? 'sem_assinatura',
    restricted: sub ? isRestricted(sub.status, sub.trial_ends_at, sub.current_period_end) : false,
    features: new Map(rows.map(r => [r.feature_key as Feature, { enabled: r.enabled, limit: r.limit_value }])),
  };
}

export function hasFeature(e: Entitlements, feature: Feature): boolean {
  return !e.restricted && !!e.features.get(feature)?.enabled;
}

/** Validação no servidor: usar antes de qualquer operação de um recurso pago. */
export function requireFeature(e: Entitlements, feature: Feature): void {
  if (e.restricted) throw new AppError('recurso_indisponivel', 'Há taxas da plataforma em atraso. Regularize em Taxas e cobrança para continuar.');
  if (!hasFeature(e, feature)) throw new AppError('recurso_indisponivel', 'Este recurso não está liberado para o seu estabelecimento.');
}

/** Verifica limite quantitativo (ex.: produtos, funcionários). */
export function requireWithinLimit(e: Entitlements, feature: Feature, currentCount: number): void {
  requireFeature(e, feature);
  const limit = e.features.get(feature)?.limit;
  if (limit != null && currentCount >= limit) throw new AppError('limite', `Limite de ${limit} atingido (${feature}).`);
}
