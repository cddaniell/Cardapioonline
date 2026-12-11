import type { Tx } from '../db';
import { AppError } from '../errors';
import { audit } from '../audit';

/**
 * Dados de todas as lojas para o administrador da plataforma (escopo de plataforma, ignora o RLS
 * por estabelecimento). Quem chama já conferiu superadmin/suporte + MFA. Abrir dados de clientes
 * (pedidos e telefones) gera um registro de auditoria — exigência da LGPD, sem guardar os dados.
 */

/** Pedido que conta como venda: real, não cancelado e não esperando o Pix. */
const SALE = `o.is_test = false AND o.status NOT IN ('cancelado', 'aguardando_pagamento')`;

export async function salesOverview(tx: Tx, now = new Date()) {
  const [r] = await tx`
    SELECT count(*) FILTER (WHERE o.created_at >= date_trunc('day', ${now}::timestamptz AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo')::int AS pedidos_hoje,
           coalesce(sum(o.total_cents) FILTER (WHERE o.created_at >= date_trunc('day', ${now}::timestamptz AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo'), 0)::bigint AS vendas_hoje,
           count(*) FILTER (WHERE o.created_at >= date_trunc('month', ${now}::timestamptz AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo')::int AS pedidos_mes,
           coalesce(sum(o.total_cents) FILTER (WHERE o.created_at >= date_trunc('month', ${now}::timestamptz AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo'), 0)::bigint AS vendas_mes,
           count(DISTINCT (o.store_id, o.customer_phone)) FILTER (WHERE o.created_at > ${now}::timestamptz - interval '30 days')::int AS clientes_30d,
           count(*)::int AS pedidos_total
    FROM orders o WHERE ${tx.unsafe(SALE)}`;
  const [s] = await tx`
    SELECT count(*) FILTER (WHERE deleted_at IS NULL)::int AS lojas,
           count(*) FILTER (WHERE deleted_at IS NULL AND is_published)::int AS publicadas
    FROM stores`;
  return {
    pedidosHoje: r.pedidos_hoje as number, vendasHojeCents: Number(r.vendas_hoje), pedidosMes: r.pedidos_mes as number,
    vendasMesCents: Number(r.vendas_mes), clientes30d: r.clientes_30d as number, pedidosTotal: r.pedidos_total as number,
    lojas: s.lojas as number, publicadas: s.publicadas as number,
  };
}

/** Lojas que mais venderam no mês (ranking). */
export function topStores(tx: Tx, limit = 10) {
  return tx<{ tenant_id: string; name: string; slug: string; pedidos: number; vendas: string }[]>`
    SELECT st.tenant_id, st.name, st.slug, count(*)::int AS pedidos, sum(o.total_cents)::bigint AS vendas
    FROM orders o JOIN stores st ON st.id = o.store_id
    WHERE ${tx.unsafe(SALE)} AND o.created_at >= date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo'
    GROUP BY st.id ORDER BY vendas DESC LIMIT ${limit}`;
}

// Ficha do estabelecimento -------------------------------------------------------------------

export async function tenantDetail(tx: Tx, tenantId: string) {
  const [t] = await tx`
    SELECT t.id, t.name, t.legal_name, t.document, t.status, t.suspended_reason, t.created_at,
           u.full_name AS owner_name, u.email AS owner_email, u.phone AS owner_phone, u.whatsapp AS owner_whatsapp, u.email_verified_at,
           (SELECT max(created_at) FROM sessions WHERE user_id = u.id) AS owner_last_login,
           s.status AS sub_status, s.commission_profile_id AS profile_id, cp.name AS profile_name
    FROM tenants t JOIN users u ON u.id = t.created_by
    LEFT JOIN subscriptions s ON s.tenant_id = t.id AND s.status <> 'cancelada'
    LEFT JOIN commission_profiles cp ON cp.id = s.commission_profile_id
    WHERE t.id = ${tenantId} AND t.deleted_at IS NULL`;
  if (!t) return null;
  const members = await tx<{ full_name: string; email: string; role: string; status: string; last_login: Date | null }[]>`
    SELECT u.full_name, u.email, r.name AS role, m.status, (SELECT max(created_at) FROM sessions WHERE user_id = u.id) AS last_login
    FROM tenant_memberships m JOIN users u ON u.id = m.user_id JOIN roles r ON r.id = m.role_id
    WHERE m.tenant_id = ${tenantId} ORDER BY m.created_at`;
  const stores = await tx`
    SELECT st.*,
      (SELECT count(*)::int FROM products p WHERE p.store_id = st.id AND p.archived_at IS NULL) AS produtos,
      (SELECT count(*)::int FROM menu_categories c WHERE c.store_id = st.id AND c.archived_at IS NULL) AS categorias,
      (SELECT count(*)::int FROM delivery_areas a WHERE a.store_id = st.id) AS bairros,
      (SELECT count(*)::int FROM orders o WHERE o.store_id = st.id AND ${tx.unsafe(SALE)}) AS pedidos,
      (SELECT coalesce(sum(o.total_cents), 0)::bigint FROM orders o WHERE o.store_id = st.id AND ${tx.unsafe(SALE)}) AS vendas,
      (SELECT coalesce(sum(o.total_cents), 0)::bigint FROM orders o WHERE o.store_id = st.id AND ${tx.unsafe(SALE)}
         AND o.created_at >= date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo') AS vendas_mes,
      (SELECT max(o.created_at) FROM orders o WHERE o.store_id = st.id AND o.is_test = false) AS ultimo_pedido,
      (SELECT json_build_object('ambiente', a.environment, 'ligado', a.enabled) FROM store_payment_accounts a WHERE a.store_id = st.id) AS pix
    FROM stores st WHERE st.tenant_id = ${tenantId} AND st.deleted_at IS NULL ORDER BY st.created_at`;
  const invoices = await tx<{ month: string; total_cents: string; status: string; due_date: string }[]>`
    SELECT to_char(month, 'YYYY-MM') AS month, total_cents, status, to_char(due_date, 'YYYY-MM-DD') AS due_date
    FROM platform_invoices WHERE tenant_id = ${tenantId} ORDER BY month DESC LIMIT 12`;
  return { tenant: t, members, stores, invoices };
}

export function storeMenu(tx: Tx, storeId: string) {
  return tx<{ category: string; visible: boolean; products: { name: string; price: number; available: boolean }[] }[]>`
    SELECT c.name AS category, c.is_visible AS visible,
      coalesce(json_agg(json_build_object('name', p.name, 'price', p.price_cents, 'available', p.is_available) ORDER BY p.position) FILTER (WHERE p.id IS NOT NULL), '[]') AS products
    FROM menu_categories c LEFT JOIN products p ON p.category_id = c.id AND p.store_id = c.store_id AND p.archived_at IS NULL
    WHERE c.store_id = ${storeId} AND c.archived_at IS NULL GROUP BY c.id ORDER BY c.position`;
}

// Pedidos e clientes (dados pessoais: abrir gera auditoria) -----------------------------------

export interface AdminOrder {
  id: string; number: number; status: string; created_at: Date; total_cents: number; payment_method: string; fulfillment: string;
  customer_name: string; customer_phone: string | null; street: string | null; street_number: string | null; area_name: string | null; is_test: boolean;
  store_name: string; store_slug: string; tenant_id: string;
}

export function listAllOrders(tx: Tx, f: { q?: string; tenantId?: string; status?: string; limit?: number }) {
  const q = f.q?.trim() ? `%${f.q.trim()}%` : null;
  const digits = f.q?.replace(/\D/g, '') || null;
  return tx<AdminOrder[]>`
    SELECT o.id, o.number, o.status, o.created_at, o.total_cents, o.payment_method, o.fulfillment, o.customer_name, o.customer_phone,
           o.street, o.street_number, o.area_name, o.is_test, st.name AS store_name, st.slug AS store_slug, st.tenant_id
    FROM orders o JOIN stores st ON st.id = o.store_id
    WHERE (${f.tenantId ?? null}::uuid IS NULL OR o.tenant_id = ${f.tenantId ?? null})
      AND (${f.status ?? null}::text IS NULL OR o.status = ${f.status ?? null})
      AND (${q}::text IS NULL OR o.customer_name ILIKE ${q} OR st.name ILIKE ${q} OR st.slug ILIKE ${q}
           OR (${digits}::text IS NOT NULL AND length(${digits}) >= 4 AND o.customer_phone LIKE '%' || ${digits} || '%'))
    ORDER BY o.created_at DESC LIMIT ${Math.min(f.limit ?? 100, 500)}`;
}

export interface AdminCustomer { phone: string; name: string; store_name: string; store_slug: string; tenant_id: string; pedidos: number; total: string; ultimo: Date; primeiro: Date }

/** Clientes = telefones que pediram em cada loja (o sistema não tem cadastro de cliente). */
export function listCustomers(tx: Tx, f: { q?: string; tenantId?: string; limit?: number }) {
  const q = f.q?.trim() ? `%${f.q.trim()}%` : null;
  const digits = f.q?.replace(/\D/g, '') || null;
  return tx<AdminCustomer[]>`
    SELECT o.customer_phone AS phone, (array_agg(o.customer_name ORDER BY o.created_at DESC))[1] AS name,
           st.name AS store_name, st.slug AS store_slug, st.tenant_id,
           count(*) FILTER (WHERE ${tx.unsafe(SALE)})::int AS pedidos,
           coalesce(sum(o.total_cents) FILTER (WHERE ${tx.unsafe(SALE)}), 0)::bigint AS total,
           max(o.created_at) AS ultimo, min(o.created_at) AS primeiro
    FROM orders o JOIN stores st ON st.id = o.store_id
    WHERE o.is_test = false AND o.customer_phone <> '0000000000'
      AND (${f.tenantId ?? null}::uuid IS NULL OR o.tenant_id = ${f.tenantId ?? null})
      AND (${q}::text IS NULL OR o.customer_name ILIKE ${q} OR st.name ILIKE ${q}
           OR (${digits}::text IS NOT NULL AND length(${digits}) >= 4 AND o.customer_phone LIKE '%' || ${digits} || '%'))
    GROUP BY o.customer_phone, st.id ORDER BY max(o.created_at) DESC LIMIT ${Math.min(f.limit ?? 200, 1000)}`;
}

/** Registro de quem abriu dados pessoais de clientes (sem copiar os dados para a auditoria). */
export async function auditDataView(tx: Tx, a: { userId: string; ip?: string | null }, what: 'pedidos' | 'clientes', tenantId: string | null, filtro?: string) {
  await audit(tx, { tenantId, actorUserId: a.userId, action: `admin.viu_${what}`, targetType: tenantId ? 'tenant' : undefined, targetId: tenantId ?? undefined, metadata: { busca: filtro ? 'sim' : 'não' }, ip: a.ip });
}

// Financeiro da plataforma ---------------------------------------------------------------------

export function revenueByMonth(tx: Tx, months = 12) {
  return tx<{ month: string; pedidos: number; vendas: string; taxas: string; retido: string; faturado: string; recebido: string; em_aberto: string }[]>`
    WITH m AS (
      SELECT generate_series(date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo') - (${months - 1} || ' months')::interval,
                             date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo'), interval '1 month')::date AS month
    )
    SELECT to_char(m.month, 'YYYY-MM') AS month,
      (SELECT count(*)::int FROM order_platform_fees f WHERE f.month = m.month) AS pedidos,
      (SELECT coalesce(sum(f.order_total_cents), 0)::bigint FROM order_platform_fees f WHERE f.month = m.month) AS vendas,
      (SELECT coalesce(sum(f.fee_cents), 0)::bigint FROM order_platform_fees f WHERE f.month = m.month) AS taxas,
      (SELECT coalesce(sum(f.retained_cents), 0)::bigint FROM order_platform_fees f WHERE f.month = m.month) AS retido,
      (SELECT coalesce(sum(i.total_cents), 0)::bigint FROM platform_invoices i WHERE i.month = m.month) AS faturado,
      (SELECT coalesce(sum(i.total_cents) FILTER (WHERE i.status = 'paga'), 0)::bigint FROM platform_invoices i WHERE i.month = m.month) AS recebido,
      (SELECT coalesce(sum(i.total_cents) FILTER (WHERE i.status = 'a_pagar'), 0)::bigint FROM platform_invoices i WHERE i.month = m.month) AS em_aberto
    FROM m ORDER BY m.month DESC`;
}

// Modo suporte ---------------------------------------------------------------------------------

export const SUPPORT_MINUTES = 60;

export async function startSupport(tx: Tx, a: { userId: string; sessionId: string; ip?: string | null }, tenantId: string, reason: string) {
  const r = reason.trim();
  if (r.length < 5) throw new AppError('invalido', 'Diga em poucas palavras o motivo (ex.: configurar o cardápio a pedido do dono).');
  const [t] = await tx`SELECT id, name FROM tenants WHERE id = ${tenantId} AND deleted_at IS NULL`;
  if (!t) throw new AppError('nao_encontrado', 'Estabelecimento não encontrado.');
  await tx`UPDATE sessions SET support_tenant_id = ${tenantId}, support_until = now() + ${SUPPORT_MINUTES + ' minutes'}::interval, support_reason = ${r.slice(0, 300)}
    WHERE id = ${a.sessionId}`;
  await audit(tx, { tenantId, actorUserId: a.userId, action: 'suporte.entrou_no_painel', targetType: 'tenant', targetId: tenantId, metadata: { motivo: r.slice(0, 300), minutos: SUPPORT_MINUTES }, ip: a.ip });
  return { name: t.name as string };
}

export async function endSupport(tx: Tx, a: { userId: string; sessionId: string; ip?: string | null }) {
  const [s] = await tx`SELECT support_tenant_id AS tenant_id FROM sessions WHERE id = ${a.sessionId} FOR UPDATE`;
  if (!s?.tenant_id) return undefined;
  await tx`UPDATE sessions SET support_tenant_id = NULL, support_until = NULL, support_reason = NULL WHERE id = ${a.sessionId}`;
  await audit(tx, { tenantId: s.tenant_id, actorUserId: a.userId, action: 'suporte.saiu_do_painel', targetType: 'tenant', targetId: s.tenant_id, ip: a.ip });
  return s.tenant_id as string;
}
