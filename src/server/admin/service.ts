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
  const [s] = await tx<{ em_teste: number; pagantes: number; inadimplentes: number; cortesia: number; taxa_personalizada: number }[]>`
    SELECT count(*) FILTER (WHERE status = 'teste')::int AS em_teste,
           count(*) FILTER (WHERE status = 'ativa')::int AS pagantes,
           count(*) FILTER (WHERE status = 'inadimplente')::int AS inadimplentes,
           count(*) FILTER (WHERE status = 'cortesia')::int AS cortesia,
           count(*) FILTER (WHERE commission_profile_id IS NOT NULL AND status <> 'cancelada')::int AS taxa_personalizada
    FROM subscriptions`;
  const [u] = await tx`SELECT count(*)::int AS usuarios FROM users`;
  return { tenants: t, billing: s, users: u.usuarios };
}

export function listTenants(tx: Tx, search?: string) {
  const q = search?.trim() ? `%${search.trim()}%` : null;
  return tx<{ id: string; name: string; status: string; created_at: Date; owner_email: string; profile_id: string | null; profile_name: string | null; sub_status: string | null; slugs: string[] }[]>`
    SELECT t.id, t.name, t.status, t.created_at, u.email AS owner_email, s.commission_profile_id AS profile_id, cp.name AS profile_name, s.status AS sub_status,
           coalesce(array_agg(st.slug::text) FILTER (WHERE st.id IS NOT NULL), '{}') AS slugs
    FROM tenants t
    JOIN users u ON u.id = t.created_by
    LEFT JOIN subscriptions s ON s.tenant_id = t.id AND s.status <> 'cancelada'
    LEFT JOIN commission_profiles cp ON cp.id = s.commission_profile_id
    LEFT JOIN stores st ON st.tenant_id = t.id
    WHERE t.deleted_at IS NULL
      AND (${q}::text IS NULL OR t.name ILIKE ${q} OR u.email ILIKE ${q} OR st.slug ILIKE ${q} OR t.id::text = ${search?.trim() ?? ''})
    GROUP BY t.id, u.email, s.commission_profile_id, cp.name, s.status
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
