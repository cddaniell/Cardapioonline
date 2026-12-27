import type { Tx } from '@/server/db';
import { localDate, zonedToUtc } from '@/lib/hours';
import { REMOVED_PHONE } from '@/server/privacy/requests';

/**
 * Relatórios e clientes saem só dos pedidos já gravados (sem tabela nova).
 * Entram nas vendas: pedidos reais (não teste), sem cancelados, sem Pix aguardando pagamento
 * e sem comanda ainda aberta. Tudo no fuso da loja e em centavos.
 */
export const PERIODS = { hoje: 'Hoje', '7d': 'Últimos 7 dias', '30d': 'Últimos 30 dias', mes: 'Este mês', 'mes-passado': 'Mês passado' } as const;
export type Period = keyof typeof PERIODS;
export const CHANNEL_LABEL = { online: 'Cardápio online', balcao: 'Balcão (PDV)', mesa: 'Mesas e comandas' } as const;
export const isPeriod = (v: unknown): v is Period => typeof v === 'string' && Object.hasOwn(PERIODS, v);

/** Início (incluso) e fim (excluso) do período, no fuso da loja. */
export function periodBounds(period: Period, now: Date, tz: string) {
  const [y, m, d] = localDate(now, tz).split('-').map(Number);
  const day = (yy: number, mm: number, dd: number) => { const t = new Date(Date.UTC(yy, mm - 1, dd)); return zonedToUtc(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate(), 0, tz); };
  const end = day(y, m, d + 1);
  switch (period) {
    case 'hoje': return { start: day(y, m, d), end };
    case '7d': return { start: day(y, m, d - 6), end };
    case '30d': return { start: day(y, m, d - 29), end };
    case 'mes': return { start: day(y, m, 1), end };
    case 'mes-passado': return { start: day(y, m - 1, 1), end: day(y, m, 1) };
  }
}

export const SOLD = (alias: string) => `NOT ${alias}.is_test AND ${alias}.status NOT IN ('cancelado', 'aguardando_pagamento') AND NOT ${alias}.tab_open`;

export interface SalesReport {
  orders: number; revenueCents: number; averageCents: number; deliveryFeesCents: number; canceled: number; platformFeesCents: number;
  byDay: { day: string; orders: number; revenueCents: number }[];
  byHour: { hour: number; orders: number }[];
  byChannel: { channel: 'online' | 'balcao' | 'mesa'; orders: number; revenueCents: number }[];
  byPayment: { method: 'dinheiro' | 'cartao' | 'pix'; orders: number; revenueCents: number }[];
  byFulfillment: { fulfillment: 'entrega' | 'retirada'; orders: number }[];
  topProducts: { name: string; quantity: number; revenueCents: number }[];
}

export async function salesReport(tx: Tx, storeId: string, tz: string, start: Date, end: Date): Promise<SalesReport> {
  const where = tx.unsafe(SOLD('o'));
  const [t] = await tx`
    SELECT count(*)::int AS orders, coalesce(sum(o.total_cents), 0)::bigint AS revenue, coalesce(sum(o.delivery_fee_cents), 0)::bigint AS fees
    FROM orders o WHERE o.store_id = ${storeId} AND ${where} AND o.created_at >= ${start} AND o.created_at < ${end}`;
  const [c] = await tx`
    SELECT count(*)::int AS n FROM orders o
    WHERE o.store_id = ${storeId} AND NOT o.is_test AND o.status = 'cancelado' AND o.created_at >= ${start} AND o.created_at < ${end}`;
  const [pf] = await tx`
    SELECT coalesce(sum(f.fee_cents), 0)::bigint AS fee FROM order_platform_fees f JOIN orders o ON o.id = f.order_id AND o.store_id = f.store_id
    WHERE f.store_id = ${storeId} AND o.created_at >= ${start} AND o.created_at < ${end}`;
  const byDay = await tx<{ day: string; orders: number; revenue: string }[]>`
    SELECT to_char((o.created_at AT TIME ZONE ${tz})::date, 'YYYY-MM-DD') AS day, count(*)::int AS orders, sum(o.total_cents)::bigint AS revenue
    FROM orders o WHERE o.store_id = ${storeId} AND ${where} AND o.created_at >= ${start} AND o.created_at < ${end}
    GROUP BY 1 ORDER BY 1`;
  const byHour = await tx<{ hour: number; orders: number }[]>`
    SELECT extract(hour FROM o.created_at AT TIME ZONE ${tz})::int AS hour, count(*)::int AS orders
    FROM orders o WHERE o.store_id = ${storeId} AND ${where} AND o.created_at >= ${start} AND o.created_at < ${end}
    GROUP BY 1 ORDER BY 1`;
  const byChannel = await tx<{ channel: SalesReport['byChannel'][number]['channel']; orders: number; revenue: string }[]>`
    SELECT o.channel, count(*)::int AS orders, sum(o.total_cents)::bigint AS revenue
    FROM orders o WHERE o.store_id = ${storeId} AND ${where} AND o.created_at >= ${start} AND o.created_at < ${end}
    GROUP BY 1 ORDER BY 3 DESC`;
  const byPayment = await tx<{ method: SalesReport['byPayment'][number]['method']; orders: number; revenue: string }[]>`
    SELECT o.payment_method AS method, count(*)::int AS orders, sum(o.total_cents)::bigint AS revenue
    FROM orders o WHERE o.store_id = ${storeId} AND ${where} AND o.created_at >= ${start} AND o.created_at < ${end}
    GROUP BY 1 ORDER BY 3 DESC`;
  const byFulfillment = await tx<{ fulfillment: 'entrega' | 'retirada'; orders: number }[]>`
    SELECT o.fulfillment, count(*)::int AS orders
    FROM orders o WHERE o.store_id = ${storeId} AND ${where} AND o.channel = 'online' AND o.created_at >= ${start} AND o.created_at < ${end}
    GROUP BY 1 ORDER BY 2 DESC`;
  const top = await tx<{ name: string; quantity: number; revenue: string }[]>`
    SELECT i.name, sum(i.quantity)::int AS quantity, sum(i.line_total_cents)::bigint AS revenue
    FROM order_items i JOIN orders o ON o.id = i.order_id AND o.store_id = i.store_id
    WHERE o.store_id = ${storeId} AND ${where} AND o.created_at >= ${start} AND o.created_at < ${end}
    GROUP BY i.name ORDER BY quantity DESC, revenue DESC, i.name LIMIT 10`;
  const orders = t.orders as number, revenue = Number(t.revenue);
  return {
    orders, revenueCents: revenue, averageCents: orders ? Math.round(revenue / orders) : 0, deliveryFeesCents: Number(t.fees),
    canceled: c.n as number, platformFeesCents: Number(pf.fee),
    byDay: byDay.map(r => ({ day: r.day, orders: r.orders, revenueCents: Number(r.revenue) })),
    byHour: byHour.map(r => ({ hour: r.hour, orders: r.orders })),
    byChannel: byChannel.map(r => ({ channel: r.channel, orders: r.orders, revenueCents: Number(r.revenue) })),
    byPayment: byPayment.map(r => ({ method: r.method, orders: r.orders, revenueCents: Number(r.revenue) })),
    byFulfillment,
    topProducts: top.map(r => ({ name: r.name, quantity: r.quantity, revenueCents: Number(r.revenue) })),
  };
}

/** Lista de dias do período (para o gráfico não pular dia sem venda). */
export function fillDays(rows: SalesReport['byDay'], start: Date, end: Date, tz: string) {
  const out: SalesReport['byDay'] = [];
  const map = new Map(rows.map(r => [r.day, r]));
  for (let t = start.getTime(); t < end.getTime(); t += 86_400_000) {
    const day = localDate(new Date(t + 3_600_000 * 3), tz);
    if (out.at(-1)?.day === day) continue;
    out.push(map.get(day) ?? { day, orders: 0, revenueCents: 0 });
  }
  return out;
}

export type Segment = 'novo' | 'frequente' | 'sumido' | 'ativo';
export interface CustomerRow {
  phone: string; name: string; orders: number; totalCents: number; averageCents: number;
  firstAt: Date; lastAt: Date; lastArea: string | null; segment: Segment;
}
export const SEGMENT_LABEL: Record<Segment, string> = { novo: 'Novo', frequente: 'Frequente', sumido: 'Sumido', ativo: 'Ativo' };
/** Sumido: sem pedir há mais de 30 dias. Frequente: 3 pedidos ou mais. Novo: um pedido só. */
export function segmentOf(orders: number, lastAt: Date, now: Date): Segment {
  if (now.getTime() - lastAt.getTime() > 30 * 86_400_000) return 'sumido';
  if (orders >= 3) return 'frequente';
  if (orders === 1) return 'novo';
  return 'ativo';
}

/**
 * Clientes da loja agrupados pelo telefone (quem pediu sem telefone, no balcão ou na mesa, não entra).
 * Pedidos anonimizados (LGPD) ficam de fora.
 */
export async function listCustomers(tx: Tx, storeId: string, now: Date, opts: { q?: string; segment?: Segment; limit?: number } = {}): Promise<CustomerRow[]> {
  const where = tx.unsafe(SOLD('o'));
  const q = (opts.q ?? '').trim();
  const digits = q.replace(/\D/g, '');
  const rows = await tx<{ phone: string; name: string; orders: number; total: string; first_at: Date; last_at: Date; last_area: string | null }[]>`
    SELECT o.customer_phone AS phone,
      (array_agg(o.customer_name ORDER BY o.created_at DESC))[1] AS name,
      count(*)::int AS orders, sum(o.total_cents)::bigint AS total, min(o.created_at) AS first_at, max(o.created_at) AS last_at,
      (array_agg(o.area_name ORDER BY o.created_at DESC) FILTER (WHERE o.area_name IS NOT NULL))[1] AS last_area
    FROM orders o
    WHERE o.store_id = ${storeId} AND ${where} AND o.customer_phone IS NOT NULL AND o.customer_phone <> ${REMOVED_PHONE}
    GROUP BY o.customer_phone
    HAVING ${q ? tx`(bool_or(o.customer_name ILIKE ${'%' + q.replace(/[\\%_]/g, m => '\\' + m) + '%'}) ${digits.length >= 3 ? tx`OR o.customer_phone LIKE ${'%' + digits + '%'}` : tx``})` : tx`true`}
    ORDER BY max(o.created_at) DESC
    LIMIT ${opts.limit ?? 2000}`;
  const list = rows.map(r => {
    const total = Number(r.total);
    return { phone: r.phone, name: r.name, orders: r.orders, totalCents: total, averageCents: Math.round(total / r.orders),
      firstAt: r.first_at, lastAt: r.last_at, lastArea: r.last_area, segment: segmentOf(r.orders, r.last_at, now) };
  });
  return opts.segment ? list.filter(c => c.segment === opts.segment) : list;
}

/** Texto seguro para CSV (separador ";", como o Excel em português abre). Evita fórmula injetada. */
export function csvCell(v: string | number | null | undefined) {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export const csvLine = (cells: (string | number | null | undefined)[]) => cells.map(csvCell).join(';');
export const centsCsv = (c: number) => (c / 100).toFixed(2).replace('.', ',');
