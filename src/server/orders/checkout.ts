import { createHash } from 'node:crypto';
import type { Tx } from '../db';
import { AppError } from '../errors';
import { rateLimit } from '../ratelimit';
import { loadStorefrontWithIds } from '../storefront/service';
import { priceCart } from '@/lib/cart';
import type { CheckoutInput } from '@/lib/order-validation';
import { trackingToken } from './token';

/**
 * Grava um pedido online feito pela vitrine. Roda em escopo de plataforma (cliente sem conta),
 * por isso toda escrita usa o tenant e a loja encontrados pelo slug, nunca valores do navegador.
 *
 * Regras:
 * - Loja publicada e ativa; fechada ou pausada não recebe pedido.
 * - Preços, adicionais, taxa e mínimo recalculados com o cardápio do banco. Se o total que o cliente
 *   viu for diferente, o pedido NÃO é gravado: o cliente revisa o carrinho.
 * - Mesma chave de envio → mesmo pedido (tocar duas vezes não duplica). Mesma chave com outro
 *   conteúdo → recusado.
 * - Número sequencial por loja, com a linha da loja travada.
 * - Limite de envios por IP e por telefone contra pedidos falsos.
 */
export interface PlaceResult { orderId: string; number: number; token: string; created: boolean }

export function requestHash(d: CheckoutInput) {
  const { idempotencyKey: _k, ...rest } = d;
  return createHash('sha256').update(JSON.stringify(rest)).digest('hex');
}

export async function placeOrder(tx: Tx, slug: string, d: CheckoutInput, ctx: { ip: string | null; now?: Date }): Promise<PlaceResult> {
  const now = ctx.now ?? new Date();
  const loaded = await loadStorefrontWithIds(tx, slug, null, now);
  if (!loaded) throw new AppError('nao_encontrado', 'Loja não encontrada.');
  const { storeId, tenantId, store } = loaded;
  if (store.demo) throw new AppError('recurso_indisponivel', 'Este é um cardápio de demonstração: ele não recebe pedidos.');
  // Trava a loja: serializa os pedidos dela (numeração e chave de envio sem corrida).
  await tx`SELECT 1 FROM stores WHERE id = ${storeId} FOR UPDATE`;

  const hash = requestHash(d);
  const [dup] = await tx<{ id: string; number: number; request_hash: string }[]>`
    SELECT id, number, request_hash FROM orders WHERE store_id = ${storeId} AND idempotency_key = ${d.idempotencyKey}`;
  if (dup) {
    if (dup.request_hash !== hash) throw new AppError('conflito', 'Este envio já foi usado para outro pedido. Atualize a página e tente de novo.');
    return { orderId: dup.id, number: dup.number, token: trackingToken(dup.id), created: false };
  }

  if (ctx.ip) await rateLimit(tx, `pedido:ip:${ctx.ip}`, 8, 600);
  await rateLimit(tx, `pedido:tel:${storeId}:${d.phone}`, 5, 600);

  if (store.status && store.status.state !== 'aberta')
    throw new AppError('recurso_indisponivel', store.status.state === 'pausada' ? 'A loja pausou os pedidos agora. Tente daqui a pouco.' : 'A loja está fechada agora. Veja o horário no cardápio.');
  if (d.fulfillment === 'entrega' && !store.delivery) throw new AppError('invalido', 'Esta loja não faz entrega. Escolha retirada.');
  if (d.fulfillment === 'retirada' && !store.pickup) throw new AppError('invalido', 'Esta loja não tem retirada. Escolha entrega.');
  const payOk = { dinheiro: store.payments.cash, cartao: store.payments.card, pix: store.payments.pix }[d.payment];
  if (!payOk) throw new AppError('invalido', 'Esta forma de pagamento não é aceita pela loja.');

  const priced = priceCart(store, d.items, d.fulfillment, d.areaId ?? null);
  if (!priced.ok) throw new AppError('conflito', priced.error);
  const t = priced.value;
  if (t.totalCents !== d.expectedTotalCents)
    throw new AppError('conflito', 'Os preços ou itens do cardápio mudaram. Confira o carrinho antes de enviar.');
  if (d.payment === 'dinheiro' && d.changeFor !== null && d.changeFor < t.totalCents)
    throw new AppError('invalido', 'O troco precisa ser para um valor maior que o total.');

  const [{ order_seq: number }] = await tx`UPDATE stores SET order_seq = order_seq + 1 WHERE id = ${storeId} RETURNING order_seq`;
  const delivery = d.fulfillment === 'entrega';
  const [o] = await tx`
    INSERT INTO orders (tenant_id, store_id, number, channel, fulfillment, customer_name, customer_phone, delivery_area_id, area_name,
      street, street_number, complement, reference, payment_method, change_for_cents, notes, subtotal_cents, delivery_fee_cents, total_cents,
      eta_minutes, idempotency_key, request_hash)
    VALUES (${tenantId}, ${storeId}, ${number}, 'online', ${d.fulfillment}, ${d.name}, ${d.phone}, ${delivery ? t.area!.id : null}, ${delivery ? t.area!.name : null},
      ${delivery ? d.street : null}, ${delivery ? d.streetNumber : null}, ${delivery ? d.complement : null}, ${delivery ? d.reference : null},
      ${d.payment}, ${d.payment === 'dinheiro' ? d.changeFor : null}, ${d.notes}, ${t.subtotalCents}, ${t.deliveryFeeCents}, ${t.totalCents},
      ${delivery ? t.area!.etaMinutes : store.pickupEta}, ${d.idempotencyKey}, ${hash})
    RETURNING id`;
  for (const [i, l] of t.lines.entries()) {
    const [it] = await tx`
      INSERT INTO order_items (tenant_id, store_id, order_id, product_id, name, size_name, unit_price_cents, quantity, line_total_cents, notes, position)
      VALUES (${tenantId}, ${storeId}, ${o.id}, ${l.productId}, ${l.name}, ${l.sizeName}, ${l.unitCents}, ${l.quantity}, ${l.lineCents}, ${l.notes}, ${i + 1})
      RETURNING id`;
    for (const [k, op] of l.options.entries())
      await tx`INSERT INTO order_item_options (tenant_id, store_id, order_item_id, group_name, option_name, price_cents, position)
        VALUES (${tenantId}, ${storeId}, ${it.id}, ${op.groupName}, ${op.optionName}, ${op.priceCents}, ${k + 1})`;
  }
  await tx`INSERT INTO order_status_history (tenant_id, store_id, order_id, from_status, to_status) VALUES (${tenantId}, ${storeId}, ${o.id}, NULL, 'novo')`;
  return { orderId: o.id, number, token: trackingToken(o.id), created: true };
}

export interface TrackedOrder {
  number: number; status: string; fulfillment: 'entrega' | 'retirada'; createdAt: Date; etaMinutes: number | null;
  customerName: string; customerPhone: string; areaName: string | null; street: string | null; streetNumber: string | null; complement: string | null; reference: string | null;
  paymentMethod: 'dinheiro' | 'cartao' | 'pix'; changeForCents: number | null; notes: string; cancelReason: string | null;
  subtotalCents: number; deliveryFeeCents: number; totalCents: number; isTest: boolean;
  store: { name: string; slug: string; whatsapp: string | null; primaryColor: string; timezone: string };
  items: { name: string; sizeName: string | null; quantity: number; lineTotalCents: number; notes: string; options: { optionName: string; priceCents: number }[] }[];
  history: { status: string; at: Date }[];
}

/** Pedido para a página de acompanhamento (id já conferido pela assinatura do link). */
export async function loadTrackedOrder(tx: Tx, orderId: string): Promise<TrackedOrder | null> {
  const [o] = await tx`
    SELECT o.*, s.name AS s_name, s.slug AS s_slug, s.whatsapp AS s_whatsapp, s.primary_color AS s_color, s.timezone AS s_tz
    FROM orders o JOIN stores s ON s.id = o.store_id WHERE o.id = ${orderId}`;
  if (!o) return null;
  const items = await tx`
    SELECT i.name, i.size_name, i.quantity, i.line_total_cents, i.notes,
      coalesce((SELECT json_agg(json_build_object('optionName', op.option_name, 'priceCents', op.price_cents) ORDER BY op.position)
        FROM order_item_options op WHERE op.order_item_id = i.id AND op.store_id = i.store_id), '[]') AS options
    FROM order_items i WHERE i.order_id = ${orderId} AND i.store_id = ${o.store_id} ORDER BY i.position`;
  const history = await tx`SELECT to_status, created_at FROM order_status_history WHERE order_id = ${orderId} AND store_id = ${o.store_id} ORDER BY created_at, id`;
  return {
    number: o.number, status: o.status, fulfillment: o.fulfillment, createdAt: o.created_at, etaMinutes: o.eta_minutes,
    customerName: o.customer_name, customerPhone: o.customer_phone, areaName: o.area_name, street: o.street, streetNumber: o.street_number,
    complement: o.complement, reference: o.reference, paymentMethod: o.payment_method, changeForCents: o.change_for_cents, notes: o.notes, cancelReason: o.cancel_reason,
    subtotalCents: o.subtotal_cents, deliveryFeeCents: o.delivery_fee_cents, totalCents: o.total_cents, isTest: o.is_test,
    store: { name: o.s_name, slug: o.s_slug, whatsapp: o.s_whatsapp, primaryColor: o.s_color, timezone: o.s_tz },
    items: items.map(i => ({ name: i.name, sizeName: i.size_name, quantity: i.quantity, lineTotalCents: i.line_total_cents, notes: i.notes, options: i.options })),
    history: history.map(h => ({ status: h.to_status, at: h.created_at })),
  };
}
