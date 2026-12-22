import 'server-only';
import type { Tx } from '../db';
import { audit } from '../audit';
import { AppError } from '../errors';

export async function hasCoupons(tx: Tx, storeId: string, now = new Date()) {
  const [row] = await tx`SELECT 1 FROM marketing_coupons WHERE store_id = ${storeId}
    AND enabled AND (expires_at IS NULL OR expires_at > ${now}) LIMIT 1`;
  return !!row;
}

export async function couponDiscount(tx: Tx, storeId: string, code: string, subtotal: number, now: Date, lock = false) {
  const [coupon] = await tx<{ id: string; discount_cents: number; min_subtotal_cents: number; max_uses: number }[]>`
    SELECT id, discount_cents, min_subtotal_cents, max_uses FROM marketing_coupons WHERE store_id = ${storeId}
    AND code = ${code} AND enabled AND (expires_at IS NULL OR expires_at > ${now}) ${lock ? tx`FOR UPDATE` : tx``}`;
  if (!coupon || subtotal < coupon.min_subtotal_cents || subtotal <= coupon.discount_cents)
    throw new AppError('conflito', 'Cupom indisponível para este pedido. Confira o código e o valor mínimo.');
  const [used] = await tx<{ total: number }[]>`
    SELECT count(*)::int AS total FROM coupon_orders c JOIN orders o ON o.id = c.order_id
    WHERE c.coupon_id = ${coupon.id} AND c.store_id = ${storeId} AND o.status <> 'cancelado'`;
  if (used.total >= coupon.max_uses) throw new AppError('conflito', 'Cupom indisponível para este pedido.');
  return { id: coupon.id, discountCents: coupon.discount_cents };
}

export async function createCoupon(tx: Tx, storeId: string, actor: { tenantId: string; userId: string }, coupon: {
  code: string; discount: number; minimum: number; max: number; expiresAt: Date | null;
}) {
  const [created] = await tx`INSERT INTO marketing_coupons (tenant_id, store_id, code, discount_cents, min_subtotal_cents, max_uses, expires_at)
    VALUES (${actor.tenantId}, ${storeId}, ${coupon.code}, ${coupon.discount}, ${coupon.minimum}, ${coupon.max}, ${coupon.expiresAt})
    ON CONFLICT (store_id, code) DO NOTHING RETURNING id`;
  if (!created) throw new AppError('conflito', 'Este código já existe nesta loja.');
  await audit(tx, { tenantId: actor.tenantId, actorUserId: actor.userId, action: 'cupom.criado', targetType: 'marketing_coupon', targetId: created.id });
}

export async function disableCoupon(tx: Tx, storeId: string, actor: { tenantId: string; userId: string }, id: string) {
  const [disabled] = await tx`UPDATE marketing_coupons SET enabled = false WHERE store_id = ${storeId} AND id = ${id} AND enabled RETURNING id`;
  if (!disabled) throw new AppError('nao_encontrado', 'Cupom ativo não encontrado.');
  await audit(tx, { tenantId: actor.tenantId, actorUserId: actor.userId, action: 'cupom.desativado', targetType: 'marketing_coupon', targetId: id });
}

export function listCoupons(tx: Tx, storeId: string) {
  return tx<{ id: string; code: string; discount_cents: number; min_subtotal_cents: number; max_uses: number; expires_at: Date | null; enabled: boolean }[]>`
    SELECT id, code, discount_cents, min_subtotal_cents, max_uses, expires_at, enabled
    FROM marketing_coupons WHERE store_id = ${storeId} ORDER BY enabled DESC, code LIMIT 200`;
}
