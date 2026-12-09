import type { Tx } from '../db';
import { AppError } from '../errors';
import { audit } from '../audit';

/** Indicadores reais do banco para o painel do superadministrador (escopo de plataforma). */
export async function platformMetrics(tx: Tx) {
  const [t] = await tx<{ total: number; ativos: number; suspensos: number; novos_30d: number }[]>`
    SELECT count(*) FILTER (WHERE deleted_at IS NULL)::int AS total,
           count(*) FILTER (WHERE status = 'ativo' AND deleted_at IS NULL)::int AS ativos,
           count(*) FILTER (WHERE status = 'suspenso' AND deleted_at IS NULL)::int AS suspensos,
           count(*) FILTER (WHERE created_at > now() - interval '30 days')::int AS novos_30d
    FROM tenants`;
  const [s] = await tx<{ em_teste: number; ativas: number; inadimplentes: number; canceladas: number; mrr_cents: string }[]>`
    SELECT count(*) FILTER (WHERE s.status = 'teste')::int AS em_teste,
           count(*) FILTER (WHERE s.status = 'ativa')::int AS ativas,
           count(*) FILTER (WHERE s.status = 'inadimplente')::int AS inadimplentes,
           count(*) FILTER (WHERE s.status = 'cancelada')::int AS canceladas,
           coalesce(sum(p.monthly_price_cents) FILTER (WHERE s.status = 'ativa'), 0)::bigint AS mrr_cents
    FROM subscriptions s JOIN plans p ON p.id = s.plan_id`;
  const [u] = await tx`SELECT count(*)::int AS usuarios FROM users`;
  return { tenants: t, subscriptions: { ...s, mrr_cents: Number(s.mrr_cents) }, users: u.usuarios };
}

export function listTenants(tx: Tx, search?: string) {
  const q = search?.trim() ? `%${search.trim()}%` : null;
  return tx<{ id: string; name: string; status: string; created_at: Date; owner_email: string; plan: string | null; sub_status: string | null; slugs: string[] }[]>`
    SELECT t.id, t.name, t.status, t.created_at, u.email AS owner_email, p.name AS plan, s.status AS sub_status,
           coalesce(array_agg(st.slug::text) FILTER (WHERE st.id IS NOT NULL), '{}') AS slugs
    FROM tenants t
    JOIN users u ON u.id = t.created_by
    LEFT JOIN subscriptions s ON s.tenant_id = t.id AND s.status <> 'cancelada'
    LEFT JOIN plans p ON p.id = s.plan_id
    LEFT JOIN stores st ON st.tenant_id = t.id
    WHERE t.deleted_at IS NULL
      AND (${q}::text IS NULL OR t.name ILIKE ${q} OR u.email ILIKE ${q} OR st.slug ILIKE ${q} OR t.id::text = ${search?.trim() ?? ''})
    GROUP BY t.id, u.email, p.name, s.status
    ORDER BY t.created_at DESC
    LIMIT 200`;
}

export async function setTenantStatus(tx: Tx, actorId: string, tenantId: string, status: 'ativo' | 'suspenso', reason: string, ip?: string | null) {
  if (status === 'suspenso' && reason.trim().length < 5) throw new AppError('invalido', 'Informe o motivo da suspensão.');
  const [row] = await tx`
    UPDATE tenants SET status = ${status}, suspended_reason = ${status === 'suspenso' ? reason.trim() : null}
    WHERE id = ${tenantId} AND deleted_at IS NULL RETURNING id`;
  if (!row) throw new AppError('nao_encontrado', 'Estabelecimento não encontrado.');
  await audit(tx, { tenantId, actorUserId: actorId, action: status === 'suspenso' ? 'tenant.suspenso' : 'tenant.reativado', targetType: 'tenant', targetId: tenantId, metadata: { motivo: reason.trim() }, ip });
}

export function recentAudit(tx: Tx, limit = 100) {
  return tx<{ id: number; created_at: Date; action: string; actor_email: string | null; tenant_name: string | null; target_type: string | null; metadata: Record<string, unknown> }[]>`
    SELECT a.id, a.created_at, a.action, u.email AS actor_email, t.name AS tenant_name, a.target_type, a.metadata
    FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id LEFT JOIN tenants t ON t.id = a.tenant_id
    ORDER BY a.id DESC LIMIT ${limit}`;
}
