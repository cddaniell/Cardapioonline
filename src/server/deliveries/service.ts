import type { Tx } from '../db';
import { dayBounds } from '../orders/admin';
import { toLatLng } from '@/lib/geo';
import type { OrderStatus } from '@/lib/order-status';

/**
 * Módulo Entregas: pedidos de entrega em andamento e o resumo do dia por setor.
 * Roda com `withTenant` (RLS) e filtra por `store_id`.
 */
export interface ActiveDelivery {
  id: string; number: number; status: OrderStatus; customerName: string; customerPhone: string;
  areaName: string | null; address: string; reference: string | null; location: { lat: number; lng: number } | null;
  paymentMethod: 'dinheiro' | 'cartao' | 'pix'; pixPaid: boolean; totalCents: number; changeForCents: number | null; createdAt: Date;
}

export async function listActiveDeliveries(tx: Tx, storeId: string): Promise<ActiveDelivery[]> {
  const rows = await tx`
    SELECT o.*, (SELECT p.status = 'pago' FROM order_payments p WHERE p.order_id = o.id AND p.store_id = o.store_id) IS TRUE AS pix_paid
    FROM orders o
    WHERE o.store_id = ${storeId} AND o.fulfillment = 'entrega' AND o.status NOT IN ('concluido', 'cancelado', 'aguardando_pagamento')
    ORDER BY (o.status = 'saiu_entrega') DESC, o.created_at LIMIT 200`;
  return rows.map(o => ({
    id: o.id, number: o.number, status: o.status, customerName: o.customer_name, customerPhone: o.customer_phone,
    areaName: o.area_name, address: `${o.street}, ${o.street_number}${o.complement ? ` – ${o.complement}` : ''}`, reference: o.reference,
    location: toLatLng(o.customer_lat, o.customer_lng), paymentMethod: o.payment_method, pixPaid: o.pix_paid,
    totalCents: o.total_cents, changeForCents: o.change_for_cents, createdAt: o.created_at,
  }));
}

/** Entregas de hoje (fuso da loja) por setor: quantidade e taxas cobradas. Sem cancelados e testes. */
export async function deliveriesToday(tx: Tx, storeId: string, tz: string, now: Date) {
  const { start, end } = dayBounds(now, tz);
  const rows = await tx<{ area: string; qty: number; fees: number }[]>`
    SELECT coalesce(area_name, '—') AS area, count(*)::int AS qty, coalesce(sum(delivery_fee_cents), 0)::int AS fees
    FROM orders WHERE store_id = ${storeId} AND fulfillment = 'entrega' AND NOT is_test
      AND status NOT IN ('cancelado', 'aguardando_pagamento') AND created_at >= ${start} AND created_at < ${end}
    GROUP BY 1 ORDER BY qty DESC, area`;
  return { byArea: rows, total: rows.reduce((n, r) => n + r.qty, 0), feesCents: rows.reduce((n, r) => n + r.fees, 0) };
}
