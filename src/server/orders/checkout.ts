import { syncOrderStock } from '@/server/stock/service';
import { findZone } from '@/lib/zones';
import { createHash } from 'node:crypto';
import type { Tx } from '../db';
import { AppError } from '../errors';
import { rateLimit } from '../ratelimit';
import { loadStorefrontWithIds } from '../storefront/service';
import { priceCart } from '@/lib/cart';
import type { CheckoutInput } from '@/lib/order-validation';
import { trackingToken } from './token';
import { PIX_MINUTES } from '@/lib/cpf';
import { toLatLng } from '@/lib/geo';
import { couponDiscount } from '../marketing/coupons';
import { requestMarketingOptIn } from '../marketing/service';
import { loyaltySettings } from '../loyalty/service';
import { assertCustomerCanOrder } from '../customers/account';

/**
 * Grava um pedido online feito pela vitrine. Roda em escopo de plataforma (o cliente não é usuário de loja),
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
 * - Pela vitrine, só com conta de cliente (a ação exige a sessão): conta ativa, termos aceitos, não
 *   bloqueada pela loja e com até 3 pedidos em andamento na loja.
 */
export interface PlaceResult { orderId: string; number: number; token: string; created: boolean; pixOnline: boolean; pixStatus: string | null; tenantId: string; totalCents: number }

export function requestHash(d: CheckoutInput) {
  // O CPF não entra nem no resumo do envio: ele só passa para o Asaas.
  const { idempotencyKey: _k, cpf: _c, ...rest } = d;
  return createHash('sha256').update(JSON.stringify(rest)).digest('hex');
}

export async function placeOrder(tx: Tx, slug: string, d: CheckoutInput, ctx: { ip: string | null; now?: Date; customerAccountId?: string | null }): Promise<PlaceResult> {
  const now = ctx.now ?? new Date();
  const loaded = await loadStorefrontWithIds(tx, slug, null, now);
  if (!loaded) throw new AppError('nao_encontrado', 'Loja não encontrada.');
  const { storeId, tenantId, store } = loaded;
  if (store.demo) throw new AppError('recurso_indisponivel', 'Este é um cardápio de demonstração: ele não recebe pedidos.');
  // Trava a loja: serializa os pedidos dela (numeração e chave de envio sem corrida).
  await tx`SELECT 1 FROM stores WHERE id = ${storeId} FOR UPDATE`;

  const hash = requestHash(d);
  const [dup] = await tx<{ id: string; number: number; request_hash: string; pix_status: string | null; total_cents: number }[]>`
    SELECT o.id, o.number, o.request_hash, o.total_cents, p.status AS pix_status FROM orders o LEFT JOIN order_payments p ON p.order_id = o.id
    WHERE o.store_id = ${storeId} AND o.idempotency_key = ${d.idempotencyKey}`;
  if (dup) {
    if (dup.request_hash !== hash) throw new AppError('conflito', 'Este envio já foi usado para outro pedido. Atualize a página e tente de novo.');
    return { orderId: dup.id, number: dup.number, token: trackingToken(dup.id), created: false, pixOnline: !!dup.pix_status, pixStatus: dup.pix_status, tenantId, totalCents: dup.total_cents };
  }

  if (ctx.ip) await rateLimit(tx, `pedido:ip:${ctx.ip}`, 8, 600);
  await rateLimit(tx, `pedido:tel:${storeId}:${d.phone}`, 5, 600);
  if (ctx.customerAccountId) {
    // Conta do cliente: ativa, com os termos aceitos, não bloqueada pela loja e com até 3 pedidos em andamento nela.
    await rateLimit(tx, `pedido:conta:${ctx.customerAccountId}`, 5, 600);
    await assertCustomerCanOrder(tx, ctx.customerAccountId, storeId);
  }

  if (store.status && store.status.state !== 'aberta')
    throw new AppError('recurso_indisponivel', store.status.state === 'pausada' ? 'A loja pausou os pedidos agora. Tente daqui a pouco.' : 'A loja está fechada agora. Veja o horário no cardápio.');
  if (d.fulfillment === 'entrega' && !store.delivery) throw new AppError('invalido', 'Esta loja não faz entrega. Escolha retirada.');
  if (d.fulfillment === 'retirada' && !store.pickup) throw new AppError('invalido', 'Esta loja não tem retirada. Escolha entrega.');
  const payOk = { dinheiro: store.payments.cash, cartao: store.payments.card, pix: store.payments.pix }[d.payment];
  if (!payOk) throw new AppError('invalido', 'Esta forma de pagamento não é aceita pela loja.');
  if (d.pixOnline && !store.pixOnline) throw new AppError('conflito', 'O Pix online desta loja não está disponível agora. Escolha pagar na entrega ou retirada.');

  if (d.fulfillment === 'entrega' && store.requireLocation && !d.location)
    throw new AppError('invalido', 'Marque no mapa onde entregar (toque em "Usar minha localização"): a loja pede para ajudar o entregador.');
  // Entrega por zona no mapa: a zona sai do ponto marcado pelo cliente (o bairro enviado pelo navegador não vale).
  let areaId = d.areaId ?? null;
  if (d.fulfillment === 'entrega' && store.deliveryMode === 'mapa') {
    if (!d.location) throw new AppError('invalido', 'Marque no mapa onde entregar: a taxa depende do local.');
    const zone = findZone(store.areas, d.location, store.location);
    if (!zone) throw new AppError('conflito', 'Este endereço está fora da área de entrega da loja. Confira o ponto no mapa ou escolha retirar.');
    areaId = zone.id;
  }
  const priced = priceCart(store, d.items, d.fulfillment, areaId);
  if (!priced.ok) throw new AppError('conflito', priced.error);
  const t = priced.value;
  const coupon = d.coupon ? await couponDiscount(tx, storeId, d.coupon, t.subtotalCents, now, true) : null;
  const discountCents = coupon?.discountCents ?? 0;
  const totalCents = t.totalCents - discountCents;
  if (totalCents !== d.expectedTotalCents)
    throw new AppError('conflito', 'Os preços ou itens do cardápio mudaram. Confira o carrinho antes de enviar.');
  if (d.payment === 'dinheiro' && d.changeFor !== null && d.changeFor < totalCents)
    throw new AppError('invalido', 'O troco precisa ser para um valor maior que o total.');

  const [{ order_seq: number }] = await tx`UPDATE stores SET order_seq = order_seq + 1 WHERE id = ${storeId} RETURNING order_seq`;
  const delivery = d.fulfillment === 'entrega';
  const loyalty = d.loyaltyOptIn ? await loyaltySettings(tx, storeId) : null;
  const [o] = await tx`
    INSERT INTO orders (tenant_id, store_id, number, channel, fulfillment, customer_name, customer_phone, delivery_area_id, area_name,
      street, street_number, complement, reference, customer_lat, customer_lng, payment_method, change_for_cents, notes, subtotal_cents, delivery_fee_cents, discount_cents, total_cents,
      eta_minutes, idempotency_key, request_hash, status, commission_enabled, loyalty_unit_cents, customer_account_id)
    VALUES (${tenantId}, ${storeId}, ${number}, 'online', ${d.fulfillment}, ${d.name}, ${d.phone}, ${delivery ? t.area!.id : null}, ${delivery ? t.area!.name : null},
      ${delivery ? d.street : null}, ${delivery ? d.streetNumber : null}, ${delivery ? d.complement : null}, ${delivery ? d.reference : null},
      ${delivery && d.location ? d.location.lat : null}, ${delivery && d.location ? d.location.lng : null},
      ${d.payment}, ${d.payment === 'dinheiro' ? d.changeFor : null}, ${d.notes}, ${t.subtotalCents}, ${t.deliveryFeeCents}, ${discountCents}, ${totalCents},
      ${delivery ? t.area!.etaMinutes : store.pickupEta}, ${d.idempotencyKey}, ${hash}, ${d.pixOnline ? 'aguardando_pagamento' : 'novo'}, false, ${loyalty?.enabled ? loyalty.unit_cents : null}, ${ctx.customerAccountId ?? null})
    RETURNING id`;
  for (const [i, l] of t.lines.entries()) {
    const [it] = await tx`
      INSERT INTO order_items (tenant_id, store_id, order_id, product_id, name, size_name, unit_price_cents, quantity, line_total_cents, notes, position)
      VALUES (${tenantId}, ${storeId}, ${o.id}, ${l.productId}, ${l.name}, ${l.sizeName}, ${l.unitCents}, ${l.quantity}, ${l.lineCents}, ${l.notes}, ${i + 1})
      RETURNING id`;
    for (const [k, op] of l.options.entries())
      await tx`INSERT INTO order_item_options (tenant_id, store_id, order_item_id, group_name, option_name, price_cents, position, product_id)
        VALUES (${tenantId}, ${storeId}, ${it.id}, ${op.groupName}, ${op.optionName}, ${op.priceCents}, ${k + 1}, ${op.productId})`;
  }
  if (coupon) await tx`INSERT INTO coupon_orders (tenant_id, store_id, coupon_id, order_id, discount_cents)
    VALUES (${tenantId}, ${storeId}, ${coupon.id}, ${o.id}, ${discountCents})`;
  if (d.marketingOptIn) await requestMarketingOptIn(tx, o.id);
  // Estoque: pedido online só passa se tiver o produto (o Pix aguardando reserva; se cancelar, devolve).
  await syncOrderStock(tx, { tenantId, userId: null }, storeId, o.id, { strict: true });
  await tx`INSERT INTO order_status_history (tenant_id, store_id, order_id, from_status, to_status) VALUES (${tenantId}, ${storeId}, ${o.id}, NULL, ${d.pixOnline ? 'aguardando_pagamento' : 'novo'})`;
  if (d.pixOnline) {
    // Sem taxa por pedido: o valor inteiro vai para a loja. A cobrança no Asaas é criada depois do commit (startCharge).
    await tx`INSERT INTO order_payments (tenant_id, store_id, order_id, amount_cents, split_fee_cents, expires_at)
      VALUES (${tenantId}, ${storeId}, ${o.id}, ${totalCents}, 0, ${new Date(now.getTime() + PIX_MINUTES * 60_000)})`;
  }
  return { orderId: o.id, number, token: trackingToken(o.id), created: true, pixOnline: d.pixOnline, pixStatus: d.pixOnline ? 'criando' : null, tenantId, totalCents };
}

export interface TrackedOrder {
  number: number; status: string; fulfillment: 'entrega' | 'retirada'; createdAt: Date; etaMinutes: number | null;
  customerName: string; customerPhone: string | null; location: { lat: number; lng: number } | null; areaName: string | null; street: string | null; streetNumber: string | null; complement: string | null; reference: string | null;
  paymentMethod: 'dinheiro' | 'cartao' | 'pix'; changeForCents: number | null; notes: string; cancelReason: string | null;
  subtotalCents: number; deliveryFeeCents: number; discountCents: number; surchargeCents: number; totalCents: number; isTest: boolean;
  /** A loja alterou o pedido depois de feito (itens, valores, pagamento ou endereço). */
  editedAt: Date | null;
  /** Pago pelo Pix online: não cobrar de novo na entrega/retirada. */
  pixPaid: boolean;
  store: { name: string; slug: string; whatsapp: string | null; primaryColor: string; timezone: string };
  items: { id: string; name: string; sizeName: string | null; quantity: number; lineTotalCents: number; notes: string; options: { optionName: string; priceCents: number }[] }[];
  history: { status: string; at: Date }[];
}

/** Pedido para a página de acompanhamento (id já conferido pela assinatura do link). */
export async function loadTrackedOrder(tx: Tx, orderId: string): Promise<TrackedOrder | null> {
  const [o] = await tx`
    SELECT o.*, (SELECT p.status = 'pago' FROM order_payments p WHERE p.order_id = o.id AND p.store_id = o.store_id) IS TRUE AS pix_paid, s.name AS s_name, s.slug AS s_slug, s.whatsapp AS s_whatsapp, s.primary_color AS s_color, s.timezone AS s_tz
    FROM orders o JOIN stores s ON s.id = o.store_id WHERE o.id = ${orderId}`;
  if (!o) return null;
  const items = await tx`
    SELECT i.id, i.name, i.size_name, i.quantity, i.line_total_cents, i.notes,
      coalesce((SELECT json_agg(json_build_object('optionName', op.option_name, 'priceCents', op.price_cents) ORDER BY op.position)
        FROM order_item_options op WHERE op.order_item_id = i.id AND op.store_id = i.store_id), '[]') AS options
    FROM order_items i WHERE i.order_id = ${orderId} AND i.store_id = ${o.store_id} ORDER BY i.position`;
  const history = await tx`SELECT to_status, created_at FROM order_status_history WHERE order_id = ${orderId} AND store_id = ${o.store_id} ORDER BY created_at, id`;
  return {
    number: o.number, status: o.status, fulfillment: o.fulfillment, createdAt: o.created_at, etaMinutes: o.eta_minutes,
    customerName: o.customer_name, customerPhone: o.customer_phone, location: toLatLng(o.customer_lat, o.customer_lng), areaName: o.area_name, street: o.street, streetNumber: o.street_number,
    complement: o.complement, reference: o.reference, paymentMethod: o.payment_method, pixPaid: o.pix_paid, changeForCents: o.change_for_cents, notes: o.notes, cancelReason: o.cancel_reason,
    subtotalCents: o.subtotal_cents, deliveryFeeCents: o.delivery_fee_cents, discountCents: o.discount_cents, surchargeCents: o.surcharge_cents, totalCents: o.total_cents, isTest: o.is_test, editedAt: o.edited_at,
    store: { name: o.s_name, slug: o.s_slug, whatsapp: o.s_whatsapp, primaryColor: o.s_color, timezone: o.s_tz },
    items: items.map(i => ({ id: i.id, name: i.name, sizeName: i.size_name, quantity: i.quantity, lineTotalCents: i.line_total_cents, notes: i.notes, options: i.options })),
    history: history.map(h => ({ status: h.to_status, at: h.created_at })),
  };
}
