import type { Tx } from '@/server/db';
import { localDate } from '@/lib/hours';
import { periodBounds, SOLD } from '@/server/reports/service';

/**
 * Números da visão geral do turno. A definição de venda é a MESMA dos Relatórios (`SOLD`):
 * pedido real (não teste), sem cancelado, sem Pix aguardando pagamento e sem comanda ainda aberta.
 * Valor = total cobrado do cliente (produtos + entrega − descontos), em centavos. Não é lucro.
 * Datas no fuso da loja. "Novos agora" é instantâneo e não depende do período.
 */
export const OVERVIEW_PERIODS = { hoje: 'Hoje', '7d': '7 dias', '30d': '30 dias' } as const;
export type OverviewPeriod = keyof typeof OVERVIEW_PERIODS;
export const isOverviewPeriod = (v: unknown): v is OverviewPeriod => typeof v === 'string' && Object.hasOwn(OVERVIEW_PERIODS, v);

const DAYS: Record<OverviewPeriod, number> = { hoje: 1, '7d': 7, '30d': 30 };

export interface SalesTotals { orders: number; revenueCents: number; averageCents: number }
export interface SeriesPoint { key: string; label: string; revenueCents: number; orders: number; partial: boolean }
export interface Overview {
  period: OverviewPeriod;
  start: Date; end: Date;
  current: SalesTotals;
  /** Mesma janela deslocada para trás (até o mesmo horário). `null` quando a loja ainda não existia nela. */
  previous: SalesTotals | null;
  series: SeriesPoint[];
  granularity: 'hora' | 'dia';
}

async function totals(tx: Tx, storeId: string, start: Date, end: Date): Promise<SalesTotals> {
  const [t] = await tx`
    SELECT count(*)::int AS orders, coalesce(sum(o.total_cents), 0)::bigint AS revenue
    FROM orders o WHERE o.store_id = ${storeId} AND ${tx.unsafe(SOLD('o'))} AND o.created_at >= ${start} AND o.created_at < ${end}`;
  const orders = t.orders as number, revenueCents = Number(t.revenue);
  return { orders, revenueCents, averageCents: orders ? Math.round(revenueCents / orders) : 0 };
}

export async function salesOverview(tx: Tx, storeId: string, tz: string, period: OverviewPeriod, now: Date): Promise<Overview> {
  const { start, end } = periodBounds(period, now, tz);
  // Até agora: a janela atual é parcial; a anterior é cortada no mesmo ponto para comparar igual com igual.
  const upTo = new Date(Math.min(now.getTime(), end.getTime()));
  const shift = DAYS[period] * 86_400_000;
  const prevStart = new Date(start.getTime() - shift), prevEnd = new Date(upTo.getTime() - shift);
  const [store] = await tx`SELECT created_at FROM stores WHERE id = ${storeId}`;
  const current = await totals(tx, storeId, start, upTo);
  const previous = store && new Date(store.created_at) <= prevStart ? await totals(tx, storeId, prevStart, prevEnd) : null;

  if (period === 'hoje') {
    const rows = await tx<{ hour: number; orders: number; revenue: string }[]>`
      SELECT extract(hour FROM o.created_at AT TIME ZONE ${tz})::int AS hour, count(*)::int AS orders, sum(o.total_cents)::bigint AS revenue
      FROM orders o WHERE o.store_id = ${storeId} AND ${tx.unsafe(SOLD('o'))} AND o.created_at >= ${start} AND o.created_at < ${upTo}
      GROUP BY 1`;
    const map = new Map(rows.map(r => [r.hour, r]));
    const nowHour = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: tz }).format(now));
    const series = Array.from({ length: nowHour + 1 }, (_, h) => ({
      key: String(h), label: `${String(h).padStart(2, '0')}h`, revenueCents: Number(map.get(h)?.revenue ?? 0), orders: map.get(h)?.orders ?? 0, partial: h === nowHour,
    }));
    return { period, start, end, current, previous, series, granularity: 'hora' };
  }

  const rows = await tx<{ day: string; orders: number; revenue: string }[]>`
    SELECT to_char((o.created_at AT TIME ZONE ${tz})::date, 'YYYY-MM-DD') AS day, count(*)::int AS orders, sum(o.total_cents)::bigint AS revenue
    FROM orders o WHERE o.store_id = ${storeId} AND ${tx.unsafe(SOLD('o'))} AND o.created_at >= ${start} AND o.created_at < ${upTo}
    GROUP BY 1`;
  const map = new Map(rows.map(r => [r.day, r]));
  const today = localDate(now, tz);
  const series: SeriesPoint[] = [];
  for (let i = DAYS[period] - 1; i >= 0; i--) {
    // Meio-dia local do dia i: evita erro de fuso/horário de verão ao andar dia a dia.
    const day = localDate(new Date(now.getTime() - i * 86_400_000), tz);
    if (series.at(-1)?.key === day) continue;
    const [, m, d] = day.split('-');
    series.push({ key: day, label: `${d}/${m}`, revenueCents: Number(map.get(day)?.revenue ?? 0), orders: map.get(day)?.orders ?? 0, partial: day === today });
  }
  return { period, start, end, current, previous, series, granularity: 'dia' };
}

/** Variação em % (inteiro) ou `null` quando não há base para comparar. */
export function changePct(current: number, previous: number | undefined | null): number | null {
  if (previous == null || previous === 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

/** Caixa aberto desde um dia anterior (esqueceram de fechar). */
export async function staleCashSession(tx: Tx, storeId: string, tz: string, now: Date): Promise<Date | null> {
  const [s] = await tx<{ opened_at: Date }[]>`SELECT opened_at FROM cash_sessions WHERE store_id = ${storeId} AND closed_at IS NULL`;
  if (!s) return null;
  return localDate(new Date(s.opened_at), tz) < localDate(now, tz) ? new Date(s.opened_at) : null;
}

/** Já existe algum pedido real (qualquer canal)? Usado só para a dica de "compartilhe o link". */
export async function hasAnyRealOrder(tx: Tx, storeId: string): Promise<boolean> {
  const [r] = await tx`SELECT EXISTS (SELECT 1 FROM orders WHERE store_id = ${storeId} AND NOT is_test) AS any`;
  return !!r.any;
}

export interface RecentOrder {
  id: string; number: number; status: string; customerName: string; totalCents: number; createdAt: Date;
  channel: 'online' | 'balcao' | 'mesa'; fulfillment: 'entrega' | 'retirada'; isTest: boolean; tabOpen: boolean;
}
/** Últimos pedidos que a loja já vê (Pix ainda não pago fica de fora, como na tela de pedidos). */
export async function recentOrders(tx: Tx, storeId: string, limit = 6): Promise<RecentOrder[]> {
  const rows = await tx`
    SELECT id, number, status, customer_name, total_cents, created_at, channel, fulfillment, is_test, tab_open
    FROM orders WHERE store_id = ${storeId} AND status <> 'aguardando_pagamento'
    ORDER BY created_at DESC LIMIT ${limit}`;
  return rows.map(o => ({
    id: o.id, number: o.number, status: o.status, customerName: o.customer_name, totalCents: o.total_cents, createdAt: o.created_at,
    channel: o.channel, fulfillment: o.fulfillment, isTest: o.is_test, tabOpen: o.tab_open,
  }));
}
