import 'server-only';
import type { Tx } from '../db';
import { audit } from '../audit';

export async function loyaltySettings(tx: Tx, storeId: string) {
  const [program] = await tx<{ unit_cents: number; enabled: boolean }[]>`
    SELECT unit_cents, enabled FROM loyalty_programs WHERE store_id = ${storeId}`;
  return program ?? { unit_cents: 1000, enabled: false };
}

export async function saveLoyalty(tx: Tx, storeId: string, actor: { tenantId: string; userId: string }, unitCents: number, enabled: boolean) {
  await tx`INSERT INTO loyalty_programs (tenant_id, store_id, unit_cents, enabled)
    VALUES (${actor.tenantId}, ${storeId}, ${unitCents}, ${enabled})
    ON CONFLICT (store_id) DO UPDATE SET unit_cents = EXCLUDED.unit_cents, enabled = EXCLUDED.enabled`;
  await audit(tx, {
    tenantId: actor.tenantId, actorUserId: actor.userId, action: 'fidelidade.configurada',
    targetType: 'store', targetId: storeId, metadata: { enabled, unitCents },
  });
}

/** O pedido e sua transição já estão travados na transação chamadora. */
export async function creditCompletedOrder(tx: Tx, storeId: string, orderId: string) {
  await tx`INSERT INTO loyalty_entries (tenant_id, store_id, order_id, kind, points)
    SELECT o.tenant_id, o.store_id, o.id, 'credit', (o.subtotal_cents - o.discount_cents) / o.loyalty_unit_cents
    FROM orders o WHERE o.id = ${orderId} AND o.store_id = ${storeId} AND o.status = 'concluido'
      AND o.channel = 'online' AND NOT o.is_test AND o.subtotal_cents - o.discount_cents >= o.loyalty_unit_cents
      AND NOT EXISTS (SELECT 1 FROM order_payments p WHERE p.order_id = o.id AND p.status <> 'pago')
    ON CONFLICT DO NOTHING`;
}

export async function reverseOrderPoints(tx: Tx, storeId: string, orderId: string) {
  await tx`INSERT INTO loyalty_entries (tenant_id, store_id, order_id, kind, points)
    SELECT tenant_id, store_id, order_id, 'reversal', points FROM loyalty_entries
    WHERE store_id = ${storeId} AND order_id = ${orderId} AND kind = 'credit'
    ON CONFLICT DO NOTHING`;
}

export async function orderPoints(tx: Tx, orderId: string) {
  const [row] = await tx<{ points: number }[]>`
    SELECT coalesce(sum(CASE WHEN kind = 'credit' THEN points ELSE -points END), 0)::int AS points
    FROM loyalty_entries WHERE order_id = ${orderId}`;
  return row.points;
}

export async function loyaltySummary(tx: Tx, storeId: string) {
  const [row] = await tx<{ earned: string; reversed: string }[]>`
    SELECT coalesce(sum(points) FILTER (WHERE kind = 'credit'), 0) AS earned,
      coalesce(sum(points) FILTER (WHERE kind = 'reversal'), 0) AS reversed
    FROM loyalty_entries WHERE store_id = ${storeId}`;
  return { earned: Number(row.earned), reversed: Number(row.reversed) };
}
