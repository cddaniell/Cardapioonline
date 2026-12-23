import 'server-only';
import type { Tx } from '../db';
import { AppError } from '../errors';
import { audit } from '../audit';
import { canCloseMonth, dueDate, invoiceMath, type InvoiceStatus } from '@/lib/billing';
import { localDate } from '@/lib/hours';
import { daysBetween, daysInMonth, monthlyPlan, planForOrders, proratedCents, type PlanCode } from '@/lib/monthly-pricing';
import { countPlanOrders, monthBounds } from './subscription';

/**
 * Faturas da mensalidade. Uma por loja e mês, fechada pela plataforma a partir do dia 2 do mês seguinte:
 * - o plano sai da quantidade de pedidos online concluídos no período cobrado (a loja nunca é bloqueada);
 * - o período cobrado começa no fim do teste grátis e termina no fim do mês (ou no cancelamento);
 * - o valor é proporcional aos dias cobrados. Mês inteiro no teste: sem fatura.
 */

export interface InvoiceRow {
  id: string; tenantId: string; tenantName?: string; month: string; ordersCount: number;
  planCode: PlanCode | null; billableDays: number | null; daysInMonth: number | null;
  feesCents: number; creditsCents: number; totalCents: number; carryOutCents: number;
  status: InvoiceStatus; dueDate: string; paidAt: Date | null; paymentNote: string | null; overdue: boolean;
}

const toInvoice = (r: Record<string, unknown>): InvoiceRow => ({
  id: r.id as string, tenantId: r.tenant_id as string, tenantName: r.tenant_name as string | undefined, month: r.month_s as string,
  ordersCount: r.orders_count as number, planCode: (r.plan_code as PlanCode | null) ?? null,
  billableDays: (r.billable_days as number | null) ?? null, daysInMonth: (r.days_in_month as number | null) ?? null,
  feesCents: Number(r.fees_cents), creditsCents: Number(r.credits_cents),
  totalCents: Number(r.total_cents), carryOutCents: Number(r.carry_out_cents), status: r.status as InvoiceStatus, dueDate: r.due_s as string,
  paidAt: r.paid_at as Date | null, paymentNote: r.payment_note as string | null, overdue: r.overdue as boolean,
});

const INVOICE_COLS = (tx: Tx) => tx`i.*, to_char(i.month, 'YYYY-MM-DD') AS month_s, to_char(i.due_date, 'YYYY-MM-DD') AS due_s,
  (i.status = 'a_pagar' AND i.due_date < (now() AT TIME ZONE 'America/Sao_Paulo')::date) AS overdue`;

export async function listTenantInvoices(tx: Tx, tenantId: string): Promise<InvoiceRow[]> {
  const rows = await tx`SELECT ${INVOICE_COLS(tx)} FROM platform_invoices i WHERE i.tenant_id = ${tenantId} ORDER BY i.month DESC LIMIT 36`;
  return rows.map(toInvoice);
}

export async function listInvoices(tx: Tx, status: 'abertas' | 'pagas' | 'todas'): Promise<InvoiceRow[]> {
  const rows = await tx`
    SELECT ${INVOICE_COLS(tx)}, t.name AS tenant_name FROM platform_invoices i JOIN tenants t ON t.id = i.tenant_id
    WHERE ${status === 'abertas' ? tx`i.status = 'a_pagar'` : status === 'pagas' ? tx`i.status = 'paga'` : tx`true`}
    ORDER BY i.month DESC, i.due_date, t.name LIMIT 300`;
  return rows.map(toInvoice);
}

export interface AdminActor { userId: string; ip?: string | null }

const lockTenant = (tx: Tx, tenantId: string) => tx`SELECT pg_advisory_xact_lock(hashtext(${'fatura:' + tenantId}))`;

/** Período cobrado de uma assinatura dentro do mês (null quando não há o que cobrar). */
export function billablePeriod(
  month: string, s: { subscribedAt: Date; trialEndsAt: Date | null; canceledAt: Date | null },
  tz = 'America/Sao_Paulo',
) {
  const { start: monthStart, end: monthEnd, next } = monthBounds(month);
  const from = new Date(Math.max(monthStart.getTime(), s.subscribedAt.getTime(), s.trialEndsAt?.getTime() ?? 0));
  const to = s.canceledAt && s.canceledAt < monthEnd ? s.canceledAt : monthEnd;
  if (to <= from) return null;
  const endDay = to.getTime() === monthEnd.getTime() ? next : localDate(to, tz);
  const days = Math.min(daysInMonth(month), daysBetween(localDate(from, tz), endDay));
  if (days <= 0) return null;
  return { from, to, days };
}

/**
 * Fecha o mês: uma fatura por loja assinante. Pode rodar de novo sem duplicar
 * (fatura única por loja e mês). Cortesia não paga; teste grátis não paga.
 */
export async function closeMonth(tx: Tx, a: AdminActor, month: string, now = new Date()) {
  if (!/^\d{4}-\d{2}-01$/.test(month)) throw new AppError('invalido', 'Mês inválido.');
  if (!canCloseMonth(month, now)) throw new AppError('invalido', 'Este mês ainda não terminou. Ele pode ser fechado a partir do dia 2 do mês seguinte.');
  const [later] = await tx`SELECT 1 FROM platform_invoices WHERE month > ${month} LIMIT 1`;
  if (later) throw new AppError('invalido', 'Já existe fatura de um mês mais recente. Feche os meses em ordem.');
  const { start: monthStart, end: monthEnd } = monthBounds(month);
  const dim = daysInMonth(month);

  // Todas as assinaturas que tocaram o mês (quem cancelou e assinou de novo tem mais de uma).
  type SubRow = { id: string; tenant_id: string; status: string; subscribed_at: Date; trial_ends_at: Date | null; canceled_at: Date | null };
  const rows = await tx<SubRow[]>`
    SELECT s.id, s.tenant_id, s.status, s.subscribed_at, s.trial_ends_at, s.canceled_at
    FROM subscriptions s JOIN tenants t ON t.id = s.tenant_id AND t.deleted_at IS NULL
    WHERE s.subscribed_at IS NOT NULL AND s.subscribed_at < ${monthEnd} AND s.status <> 'cortesia'
      AND (s.status <> 'cancelada' OR s.canceled_at > ${monthStart})
    ORDER BY s.tenant_id, s.subscribed_at`;
  const byTenant = new Map<string, SubRow[]>();
  for (const r of rows) byTenant.set(r.tenant_id, [...(byTenant.get(r.tenant_id) ?? []), r]);

  let created = 0, skipped = 0, totalCents = 0;
  for (const [tenantId, subs] of byTenant) {
    await lockTenant(tx, tenantId);
    const [exists] = await tx`SELECT id FROM platform_invoices WHERE tenant_id = ${tenantId} AND month = ${month}`;
    if (exists) { skipped++; continue; }
    let days = 0, orders = 0;
    for (const s of subs) {
      const period = billablePeriod(month, { subscribedAt: s.subscribed_at, trialEndsAt: s.trial_ends_at, canceledAt: s.status === 'cancelada' ? s.canceled_at : null });
      if (!period) continue;
      days += period.days;
      orders += await countPlanOrders(tx, tenantId, period.from, period.to);
    }
    days = Math.min(days, dim);
    if (days <= 0) { skipped++; continue; }
    const plan = planForOrders(orders);
    const amount = proratedCents(plan.cents, days, dim);
    const [last] = await tx`SELECT carry_out_cents FROM platform_invoices WHERE tenant_id = ${tenantId} ORDER BY month DESC LIMIT 1`;
    const carryIn = Number(last?.carry_out_cents ?? 0);
    const { totalCents: total, carryOutCents } = invoiceMath(amount, carryIn);
    const [inv] = await tx`
      INSERT INTO platform_invoices (tenant_id, month, orders_count, base_cents, fees_cents, credits_cents, total_cents, carry_out_cents,
        status, due_date, closed_by, plan_code, billable_days, days_in_month)
      VALUES (${tenantId}, ${month}, ${orders}, 0, ${amount}, ${carryIn}, ${total}, ${carryOutCents},
        ${total > 0 ? 'a_pagar' : 'zerada'}, ${dueDate(now)}, ${a.userId}, ${plan.code}, ${days}, ${dim})
      RETURNING id`;
    // O plano da assinatura vigente acompanha o mês fechado; o teste que acabou vira assinatura ativa.
    await tx`UPDATE subscriptions SET plan_code = ${plan.code},
      status = CASE WHEN status = 'teste' AND trial_ends_at <= ${monthEnd} THEN 'ativa' ELSE status END, updated_at = now()
      WHERE tenant_id = ${tenantId} AND status NOT IN ('cancelada', 'cortesia') AND subscribed_at IS NOT NULL`;
    await audit(tx, { tenantId, actorUserId: a.userId, action: 'fatura.fechada', targetType: 'platform_invoice', targetId: inv.id,
      metadata: { mes: month, plano: plan.code, pedidos: orders, dias: days, total_centavos: total }, ip: a.ip });
    created++; totalCents += total;
  }
  return { created, skipped, totalCents };
}

/** Registro manual de pagamento (Pix ou boleto recebido fora do sistema). */
export async function markInvoicePaid(tx: Tx, a: AdminActor, invoiceId: string, note: string) {
  const [inv] = await tx`UPDATE platform_invoices SET status = 'paga', paid_at = now(), paid_by = ${a.userId}, payment_note = ${note || null}
    WHERE id = ${invoiceId} AND status = 'a_pagar' RETURNING tenant_id, total_cents`;
  if (!inv) throw new AppError('conflito', 'Esta fatura não está em aberto.');
  await audit(tx, { tenantId: inv.tenant_id, actorUserId: a.userId, action: 'fatura.paga', targetType: 'platform_invoice', targetId: invoiceId, metadata: { total_centavos: Number(inv.total_cents) }, ip: a.ip });
}

/** Números para o admin: assinaturas por fase, mensalidade prevista e faturas em aberto/vencidas. */
export async function billingMetrics(tx: Tx, now = new Date()) {
  const subs = await tx<{ status: string; plan_code: string | null; trial_ends_at: Date | null; subscribed_at: Date | null }[]>`
    SELECT status, plan_code, trial_ends_at, subscribed_at FROM subscriptions WHERE status <> 'cancelada'`;
  let trial = 0, active = 0, pending = 0, courtesy = 0, mrrCents = 0;
  for (const s of subs) {
    if (s.status === 'cortesia') { courtesy++; continue; }
    if (!s.subscribed_at) { pending++; continue; }
    if (s.trial_ends_at && s.trial_ends_at > now) trial++;
    else { active++; mrrCents += monthlyPlan(s.plan_code)?.cents ?? 0; }
  }
  const [r] = await tx`
    SELECT (SELECT coalesce(sum(total_cents), 0)::bigint FROM platform_invoices WHERE status = 'a_pagar') AS aberto,
           (SELECT count(*)::int FROM platform_invoices WHERE status = 'a_pagar' AND due_date < (now() AT TIME ZONE 'America/Sao_Paulo')::date) AS vencidas,
           (SELECT coalesce(sum(total_cents), 0)::bigint FROM platform_invoices WHERE status = 'a_pagar' AND due_date < (now() AT TIME ZONE 'America/Sao_Paulo')::date) AS vencido`;
  return {
    trial, active, pending, courtesy, mrrCents,
    openCents: Number(r.aberto), overdueCount: r.vencidas as number, overdueCents: Number(r.vencido),
  };
}

/**
 * Alertas (só avisam): pedidos online abertos há mais de 24 h e muitos cancelamentos nos últimos 30 dias.
 * Pedido cancelado não conta para o plano, então cancelamento demais merece um olhar.
 */
export async function orderAlerts(tx: Tx) {
  const rows = await tx`
    SELECT t.id AS tenant_id, t.name AS tenant_name, s.slug,
      count(*) FILTER (WHERE o.status NOT IN ('concluido', 'cancelado', 'aguardando_pagamento') AND o.created_at < now() - interval '24 hours')::int AS abertos,
      count(*) FILTER (WHERE o.created_at > now() - interval '30 days')::int AS pedidos,
      count(*) FILTER (WHERE o.status = 'cancelado' AND o.created_at > now() - interval '30 days')::int AS cancelados
    FROM orders o JOIN stores s ON s.id = o.store_id JOIN tenants t ON t.id = o.tenant_id
    WHERE o.channel = 'online' AND NOT o.is_test
    GROUP BY t.id, t.name, s.slug
    HAVING count(*) FILTER (WHERE o.status NOT IN ('concluido', 'cancelado', 'aguardando_pagamento') AND o.created_at < now() - interval '24 hours') > 0
        OR (count(*) FILTER (WHERE o.created_at > now() - interval '30 days') >= 5
            AND count(*) FILTER (WHERE o.status = 'cancelado' AND o.created_at > now() - interval '30 days') * 100
                >= 30 * count(*) FILTER (WHERE o.created_at > now() - interval '30 days'))
    ORDER BY 4 DESC, 6 DESC LIMIT 50`;
  return rows.map(r => ({ tenantId: r.tenant_id as string, tenantName: r.tenant_name as string, slug: r.slug as string, openOver24h: r.abertos as number, orders30d: r.pedidos as number, canceled30d: r.cancelados as number }));
}
