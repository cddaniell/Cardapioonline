import type { Tx } from '../db';
import { AppError } from '../errors';
import { audit } from '../audit';
import { calculateFee, feeApplies } from './commission';
import { tenantBilling } from './service';
import { canCloseMonth, dueDate, invoiceMath, monthOf, type InvoiceStatus } from '@/lib/billing';

/**
 * Taxa da plataforma por pedido e fatura mensal.
 * - A taxa nasce quando o pedido ONLINE é concluído (uma vez por pedido) e fica congelada.
 * - Faixas e teto usam o acumulado do mês do estabelecimento; uma trava por estabelecimento
 *   (advisory lock) impede que dois pedidos concluídos juntos calculem com o mesmo acumulado.
 * - Fechar o mês, marcar como paga e estornar são operações da plataforma (RLS só deixa a plataforma gravar).
 */

const lockTenant = (tx: Tx, tenantId: string) => tx`SELECT pg_advisory_xact_lock(hashtext(${'taxa:' + tenantId}))`;

export interface FreezeInput { tenantId: string; storeId: string; orderId: string; orderNumber: number; channel: string; subtotalCents: number; totalCents: number; timezone: string; now: Date }

/** Grava a taxa do pedido concluído. Idempotente: se já existe, não grava de novo. Balcão e mesa não geram taxa. */
export async function freezeOrderFee(tx: Tx, o: FreezeInput) {
  if (o.channel !== 'online') return null;
  await lockTenant(tx, o.tenantId);
  const [exists] = await tx`SELECT id, fee_cents FROM order_platform_fees WHERE order_id = ${o.orderId}`;
  if (exists) return { feeCents: Number(exists.fee_cents), created: false };

  const month = monthOf(o.now, o.timezone);
  const billing = await tenantBilling(tx, o.tenantId);
  const exempt = !billing.profile ? 'sem_taxa' : !feeApplies(billing.status, billing.trialEndsAt, o.now) ? (billing.status === 'cortesia' ? 'cortesia' : 'teste') : null;
  let baseCents = 0, feeCents = 0;
  if (billing.profile) {
    const [mtd] = await tx`
      SELECT coalesce(sum(base_cents), 0)::bigint AS base, coalesce(sum(fee_cents), 0)::bigint AS fee
      FROM order_platform_fees WHERE tenant_id = ${o.tenantId} AND month = ${month} AND exempt_reason IS NULL`;
    const r = calculateFee(billing.profile, { subtotalCents: o.subtotalCents, totalCents: o.totalCents }, { baseCents: Number(mtd.base), feeCents: Number(mtd.fee) });
    baseCents = r.baseCents;
    feeCents = exempt ? 0 : r.feeCents;
  }
  const p = billing.profile;
  // Pix online pago com split: a parte da taxa já retida no Asaas sai da fatura (Etapa 6).
  const [paid] = await tx`SELECT split_fee_cents FROM order_payments WHERE order_id = ${o.orderId} AND status = 'pago'`;
  const retainedCents = Number(paid?.split_fee_cents ?? 0);
  const snapshot = p ? { name: p.name, mode: p.mode, base: p.base, rateBps: p.rateBps, tiers: p.tiers, minFeeCents: p.minFeeCents, maxFeeCents: p.maxFeeCents, monthlyCapCents: p.monthlyCapCents, status: billing.status } : { status: billing.status };
  await tx`INSERT INTO order_platform_fees (tenant_id, store_id, order_id, order_number, month, order_total_cents, base_cents, fee_cents, profile_id, profile_snapshot, exempt_reason, retained_cents)
    VALUES (${o.tenantId}, ${o.storeId}, ${o.orderId}, ${o.orderNumber}, ${month}, ${o.totalCents}, ${baseCents}, ${feeCents}, ${p?.id ?? null}, ${tx.json(snapshot as never)}, ${exempt}, ${retainedCents})`;
  return { feeCents, retainedCents, created: true };
}

/**
 * Taxa prevista para um pedido que ainda vai ser pago (split do Pix online). Usa o acumulado do mês
 * até agora; o valor definitivo é calculado na conclusão e a diferença acerta na fatura.
 */
export async function estimateFee(tx: Tx, o: { tenantId: string; subtotalCents: number; totalCents: number; timezone: string; now: Date }) {
  const billing = await tenantBilling(tx, o.tenantId);
  if (!billing.profile || !feeApplies(billing.status, billing.trialEndsAt, o.now)) return 0;
  const month = monthOf(o.now, o.timezone);
  const [mtd] = await tx`
    SELECT coalesce(sum(base_cents), 0)::bigint AS base, coalesce(sum(fee_cents), 0)::bigint AS fee
    FROM order_platform_fees WHERE tenant_id = ${o.tenantId} AND month = ${month} AND exempt_reason IS NULL`;
  const r = calculateFee(billing.profile, { subtotalCents: o.subtotalCents, totalCents: o.totalCents }, { baseCents: Number(mtd.base), feeCents: Number(mtd.fee) });
  return Math.min(r.feeCents, o.totalCents);
}

// Leitura (loja e plataforma) -------------------------------------------------------------

export interface FeeLine {
  id: string; orderNumber: number; createdAt: Date; orderTotalCents: number; baseCents: number; feeCents: number;
  exemptReason: 'cortesia' | 'teste' | 'sem_taxa' | null; rateBps: number | null; mode: string | null;
  /** Parte da taxa já retida no Pix online (split). */
  retainedCents: number;
  credit: { amountCents: number; reason: string; at: Date } | null; invoiceId: string | null; storeName: string;
}

export interface InvoiceRow {
  id: string; tenantId: string; tenantName?: string; month: string; ordersCount: number; baseCents: number; feesCents: number; creditsCents: number;
  totalCents: number; carryOutCents: number; status: InvoiceStatus; dueDate: string; paidAt: Date | null; paymentNote: string | null; overdue: boolean;
}

const toInvoice = (r: Record<string, unknown>): InvoiceRow => ({
  id: r.id as string, tenantId: r.tenant_id as string, tenantName: r.tenant_name as string | undefined, month: r.month_s as string,
  ordersCount: r.orders_count as number, baseCents: Number(r.base_cents), feesCents: Number(r.fees_cents), creditsCents: Number(r.credits_cents),
  totalCents: Number(r.total_cents), carryOutCents: Number(r.carry_out_cents), status: r.status as InvoiceStatus, dueDate: r.due_s as string,
  paidAt: r.paid_at as Date | null, paymentNote: r.payment_note as string | null, overdue: r.overdue as boolean,
});

/** Taxas de um mês (por pedido), com estorno quando houver. */
export async function monthFees(tx: Tx, tenantId: string, month: string): Promise<FeeLine[]> {
  const rows = await tx`
    SELECT f.*, s.name AS store_name, c.amount_cents AS c_amount, c.reason AS c_reason, c.created_at AS c_at
    FROM order_platform_fees f JOIN stores s ON s.id = f.store_id
    LEFT JOIN platform_fee_credits c ON c.fee_id = f.id
    WHERE f.tenant_id = ${tenantId} AND f.month = ${month} ORDER BY f.created_at DESC, f.order_number DESC`;
  return rows.map(f => ({
    id: f.id, orderNumber: f.order_number, createdAt: f.created_at, orderTotalCents: Number(f.order_total_cents), baseCents: Number(f.base_cents),
    feeCents: Number(f.fee_cents), retainedCents: Number(f.retained_cents), exemptReason: f.exempt_reason, rateBps: f.profile_snapshot?.rateBps ?? null, mode: f.profile_snapshot?.mode ?? null,
    credit: f.c_amount ? { amountCents: Number(f.c_amount), reason: f.c_reason, at: f.c_at } : null, invoiceId: f.invoice_id, storeName: f.store_name,
  }));
}

/** Totais do mês ainda não faturado (para o extrato "até agora"). */
export function summarize(lines: FeeLine[]) {
  const charged = lines.filter(l => !l.exemptReason);
  return {
    orders: lines.length,
    baseCents: charged.reduce((s, l) => s + l.baseCents, 0),
    feesCents: lines.reduce((s, l) => s + l.feeCents, 0),
    creditsCents: lines.reduce((s, l) => s + (l.credit?.amountCents ?? 0), 0),
    retainedCents: lines.reduce((s, l) => s + l.retainedCents, 0),
  };
}

const INVOICE_COLS = (tx: Tx) => tx`i.*, to_char(i.month, 'YYYY-MM-DD') AS month_s, to_char(i.due_date, 'YYYY-MM-DD') AS due_s,
  (i.status = 'a_pagar' AND i.due_date < (now() AT TIME ZONE 'America/Sao_Paulo')::date) AS overdue`;

export async function listTenantInvoices(tx: Tx, tenantId: string): Promise<InvoiceRow[]> {
  const rows = await tx`SELECT ${INVOICE_COLS(tx)} FROM platform_invoices i WHERE i.tenant_id = ${tenantId} ORDER BY i.month DESC LIMIT 36`;
  return rows.map(toInvoice);
}

/** Meses com taxa ou fatura, do mais recente para o mais antigo (para escolher o extrato). */
export async function feeMonths(tx: Tx, tenantId: string): Promise<string[]> {
  const rows = await tx`
    SELECT DISTINCT to_char(m, 'YYYY-MM-DD') AS m FROM (
      SELECT month AS m FROM order_platform_fees WHERE tenant_id = ${tenantId}
      UNION SELECT month FROM platform_invoices WHERE tenant_id = ${tenantId}) x ORDER BY m DESC LIMIT 36`;
  return rows.map(r => r.m as string);
}

/** Crédito de estorno ainda não descontado + saldo que sobrou da última fatura. */
export async function pendingCredit(tx: Tx, tenantId: string) {
  const [c] = await tx`SELECT coalesce(sum(amount_cents), 0)::bigint AS n FROM platform_fee_credits WHERE tenant_id = ${tenantId} AND invoice_id IS NULL`;
  const [last] = await tx`SELECT carry_out_cents FROM platform_invoices WHERE tenant_id = ${tenantId} ORDER BY month DESC LIMIT 1`;
  return Number(c.n) + Number(last?.carry_out_cents ?? 0);
}

// Plataforma ----------------------------------------------------------------------------

export interface AdminActor { userId: string; ip?: string | null }

/**
 * Fecha o mês: uma fatura por estabelecimento com taxa ou estorno pendente. Pode rodar de novo
 * sem duplicar (fatura única por estabelecimento e mês). Também recolhe taxas antigas que ficaram de fora.
 */
export async function closeMonth(tx: Tx, a: AdminActor, month: string, now = new Date()) {
  if (!/^\d{4}-\d{2}-01$/.test(month)) throw new AppError('invalido', 'Mês inválido.');
  if (!canCloseMonth(month, now)) throw new AppError('invalido', 'Este mês ainda não terminou. Ele pode ser fechado a partir do dia 2 do mês seguinte.');
  const [later] = await tx`SELECT 1 FROM platform_invoices WHERE month > ${month} LIMIT 1`;
  if (later) throw new AppError('invalido', 'Já existe fatura de um mês mais recente. Feche os meses em ordem.');

  const tenants = await tx<{ tenant_id: string }[]>`
    SELECT tenant_id FROM order_platform_fees WHERE month <= ${month} AND invoice_id IS NULL
    UNION SELECT tenant_id FROM platform_fee_credits WHERE invoice_id IS NULL`;
  let created = 0, skipped = 0, totalCents = 0;
  for (const { tenant_id: tenantId } of tenants) {
    await lockTenant(tx, tenantId);
    const [exists] = await tx`SELECT id FROM platform_invoices WHERE tenant_id = ${tenantId} AND month = ${month}`;
    if (exists) { skipped++; continue; }
    const fees = await tx`SELECT id, base_cents, fee_cents, exempt_reason, retained_cents FROM order_platform_fees WHERE tenant_id = ${tenantId} AND month <= ${month} AND invoice_id IS NULL FOR UPDATE`;
    const credits = await tx`SELECT id, amount_cents FROM platform_fee_credits WHERE tenant_id = ${tenantId} AND invoice_id IS NULL FOR UPDATE`;
    const [last] = await tx`SELECT carry_out_cents FROM platform_invoices WHERE tenant_id = ${tenantId} ORDER BY month DESC LIMIT 1`;
    const feesCents = fees.reduce((s, f) => s + Number(f.fee_cents), 0);
    const baseCents = fees.filter(f => !f.exempt_reason).reduce((s, f) => s + Number(f.base_cents), 0);
    // Taxa já retida no Pix online conta como valor já pago (desconta como crédito).
    const retainedCents = fees.reduce((s, f) => s + Number(f.retained_cents), 0);
    const creditsCents = credits.reduce((s, c) => s + Number(c.amount_cents), 0) + Number(last?.carry_out_cents ?? 0) + retainedCents;
    const { totalCents: total, carryOutCents } = invoiceMath(feesCents, creditsCents);
    const [inv] = await tx`
      INSERT INTO platform_invoices (tenant_id, month, orders_count, base_cents, fees_cents, credits_cents, total_cents, carry_out_cents, status, due_date, closed_by)
      VALUES (${tenantId}, ${month}, ${fees.length}, ${baseCents}, ${feesCents}, ${creditsCents}, ${total}, ${carryOutCents}, ${total > 0 ? 'a_pagar' : 'zerada'}, ${dueDate(now)}, ${a.userId})
      RETURNING id`;
    if (fees.length) await tx`UPDATE order_platform_fees SET invoice_id = ${inv.id} WHERE id IN ${tx(fees.map(f => f.id as string))}`;
    if (credits.length) await tx`UPDATE platform_fee_credits SET invoice_id = ${inv.id} WHERE id IN ${tx(credits.map(c => c.id as string))}`;
    await audit(tx, { tenantId, actorUserId: a.userId, action: 'fatura.fechada', targetType: 'platform_invoice', targetId: inv.id, metadata: { mes: month, total_centavos: total, pedidos: fees.length }, ip: a.ip });
    created++; totalCents += total;
  }
  return { created, skipped, totalCents };
}

/** Registro manual de pagamento (sem cobrança real). */
export async function markInvoicePaid(tx: Tx, a: AdminActor, invoiceId: string, note: string) {
  const [inv] = await tx`UPDATE platform_invoices SET status = 'paga', paid_at = now(), paid_by = ${a.userId}, payment_note = ${note || null}
    WHERE id = ${invoiceId} AND status = 'a_pagar' RETURNING tenant_id, total_cents`;
  if (!inv) throw new AppError('conflito', 'Esta fatura não está em aberto.');
  await audit(tx, { tenantId: inv.tenant_id, actorUserId: a.userId, action: 'fatura.paga', targetType: 'platform_invoice', targetId: invoiceId, metadata: { total_centavos: Number(inv.total_cents) }, ip: a.ip });
}

/** Estorno da taxa inteira de um pedido. Vira crédito na próxima fatura fechada. */
export async function refundFee(tx: Tx, a: AdminActor, feeId: string, reason: string) {
  const [f] = await tx`SELECT id, tenant_id, fee_cents, order_number FROM order_platform_fees WHERE id = ${feeId} FOR UPDATE`;
  if (!f) throw new AppError('nao_encontrado', 'Taxa não encontrada.');
  if (Number(f.fee_cents) === 0) throw new AppError('invalido', 'Este pedido não pagou taxa.');
  const [done] = await tx`SELECT 1 FROM platform_fee_credits WHERE fee_id = ${feeId}`;
  if (done) throw new AppError('conflito', 'A taxa deste pedido já foi estornada.');
  await tx`INSERT INTO platform_fee_credits (tenant_id, fee_id, amount_cents, reason, created_by) VALUES (${f.tenant_id}, ${feeId}, ${f.fee_cents}, ${reason}, ${a.userId})`;
  await audit(tx, { tenantId: f.tenant_id, actorUserId: a.userId, action: 'fatura.estorno', targetType: 'order_platform_fee', targetId: feeId, metadata: { pedido: f.order_number, valor_centavos: Number(f.fee_cents) }, ip: a.ip });
}

export async function listInvoices(tx: Tx, status: 'abertas' | 'pagas' | 'todas'): Promise<InvoiceRow[]> {
  const rows = await tx`
    SELECT ${INVOICE_COLS(tx)}, t.name AS tenant_name FROM platform_invoices i JOIN tenants t ON t.id = i.tenant_id
    WHERE ${status === 'abertas' ? tx`i.status = 'a_pagar'` : status === 'pagas' ? tx`i.status = 'paga'` : tx`true`}
    ORDER BY i.month DESC, i.due_date, t.name LIMIT 300`;
  return rows.map(toInvoice);
}

/** Números para o admin: taxas do mês corrente, em aberto e vencidas. */
export async function billingMetrics(tx: Tx, now = new Date()) {
  const month = monthOf(now, 'America/Sao_Paulo');
  const [r] = await tx`
    SELECT (SELECT coalesce(sum(fee_cents), 0)::bigint FROM order_platform_fees WHERE month = ${month}) AS mes,
           (SELECT count(*)::int FROM order_platform_fees WHERE month = ${month} AND exempt_reason IS NULL) AS pedidos_mes,
           (SELECT coalesce(sum(total_cents), 0)::bigint FROM platform_invoices WHERE status = 'a_pagar') AS aberto,
           (SELECT count(*)::int FROM platform_invoices WHERE status = 'a_pagar' AND due_date < (now() AT TIME ZONE 'America/Sao_Paulo')::date) AS vencidas,
           (SELECT coalesce(sum(total_cents), 0)::bigint FROM platform_invoices WHERE status = 'a_pagar' AND due_date < (now() AT TIME ZONE 'America/Sao_Paulo')::date) AS vencido`;
  return { monthFeesCents: Number(r.mes), monthOrders: r.pedidos_mes as number, openCents: Number(r.aberto), overdueCount: r.vencidas as number, overdueCents: Number(r.vencido) };
}

/**
 * Alertas de possível fuga de taxa (só avisam, não cobram): pedidos online abertos há mais de 24 h
 * (a taxa só nasce na conclusão) e muitos cancelamentos nos últimos 30 dias.
 */
export async function feeAlerts(tx: Tx) {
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
