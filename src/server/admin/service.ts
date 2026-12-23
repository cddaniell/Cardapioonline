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
  const [s] = await tx<{ em_teste: number; pagantes: number; aguardando: number; inadimplentes: number; cortesia: number }[]>`
    SELECT count(*) FILTER (WHERE subscribed_at IS NOT NULL AND status IN ('teste', 'ativa') AND trial_ends_at > now())::int AS em_teste,
           count(*) FILTER (WHERE subscribed_at IS NOT NULL AND status IN ('teste', 'ativa') AND (trial_ends_at IS NULL OR trial_ends_at <= now()))::int AS pagantes,
           count(*) FILTER (WHERE subscribed_at IS NULL AND status IN ('teste', 'ativa'))::int AS aguardando,
           count(*) FILTER (WHERE status = 'inadimplente')::int AS inadimplentes,
           count(*) FILTER (WHERE status = 'cortesia')::int AS cortesia
    FROM subscriptions`;
  const [u] = await tx`SELECT count(*)::int AS usuarios FROM users`;
  return { tenants: t, billing: s, users: u.usuarios };
}

export function listTenants(tx: Tx, search?: string) {
  const q = search?.trim() ? `%${search.trim()}%` : null;
  return tx<{ id: string; name: string; status: string; created_at: Date; owner_email: string; plan_code: string | null; subscribed_at: Date | null; trial_ends_at: Date | null; sub_status: string | null; vendas_mes: string; pedidos_mes: number; stores: { id: string; slug: string; demo: boolean }[] }[]>`
    SELECT t.id, t.name, t.status, t.created_at, u.email AS owner_email, s.plan_code, s.subscribed_at, s.trial_ends_at, s.status AS sub_status,
           (SELECT coalesce(sum(o.total_cents), 0)::bigint FROM orders o WHERE o.tenant_id = t.id AND o.is_test = false AND o.status NOT IN ('cancelado', 'aguardando_pagamento')
              AND o.created_at >= date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo') AS vendas_mes,
           (SELECT count(*)::int FROM orders o WHERE o.tenant_id = t.id AND o.is_test = false AND o.status NOT IN ('cancelado', 'aguardando_pagamento')
              AND o.created_at >= date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo') AS pedidos_mes,
           coalesce(json_agg(json_build_object('id', st.id, 'slug', st.slug, 'demo', st.is_demo) ORDER BY st.created_at) FILTER (WHERE st.id IS NOT NULL), '[]') AS stores
    FROM tenants t
    JOIN users u ON u.id = t.created_by
    LEFT JOIN subscriptions s ON s.tenant_id = t.id AND s.status <> 'cancelada'
    LEFT JOIN stores st ON st.tenant_id = t.id
    WHERE t.deleted_at IS NULL
      AND (${q}::text IS NULL OR t.name ILIKE ${q} OR u.email ILIKE ${q} OR st.slug ILIKE ${q} OR t.id::text = ${search?.trim() ?? ''})
    GROUP BY t.id, u.email, s.plan_code, s.subscribed_at, s.trial_ends_at, s.status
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

/**
 * Marca (ou desmarca) uma loja como demonstração: o cardápio aparece como exemplo no site,
 * não recebe pedidos e fica fora das métricas de ativação. Não cria nem altera produtos.
 */
export async function setStoreDemo(tx: Tx, actorId: string, storeId: string, demo: boolean, ip?: string | null) {
  const [row] = await tx`UPDATE stores SET is_demo = ${demo} WHERE id = ${storeId} AND deleted_at IS NULL RETURNING tenant_id, slug`;
  if (!row) throw new AppError('nao_encontrado', 'Loja não encontrada.');
  await audit(tx, { tenantId: row.tenant_id, actorUserId: actorId, action: demo ? 'loja.demonstracao_ligada' : 'loja.demonstracao_desligada', targetType: 'store', targetId: storeId, metadata: { slug: row.slug }, ip });
}

export function recentAudit(tx: Tx, limit = 100) {
  return tx<{ id: number; created_at: Date; action: string; actor_email: string | null; tenant_name: string | null; target_type: string | null; metadata: Record<string, unknown> }[]>`
    SELECT a.id, a.created_at, a.action, u.email AS actor_email, t.name AS tenant_name, a.target_type, a.metadata
    FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id LEFT JOIN tenants t ON t.id = a.tenant_id
    ORDER BY a.id DESC LIMIT ${limit}`;
}
