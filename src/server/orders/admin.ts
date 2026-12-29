import { queueOrderAlert } from '../whatsapp/order-alerts';
import { creditCompletedOrder } from '@/server/loyalty/service';
import { syncOrderStock } from '@/server/stock/service';
import type { Tx } from '../db';
import { AppError } from '../errors';
import { audit } from '../audit';
import { loadTrackedOrder } from './checkout';
import { localDate, zonedToUtc } from '@/lib/hours';
import { isFinal, nextStatuses, STALE_MINUTES, type OrderStatus } from '@/lib/order-status';

/**
 * Painel de pedidos da loja. Todas as funções recebem `tx` aberto com `withTenant`
 * (o RLS só mostra pedidos do tenant da sessão) e ainda filtram por `store_id`.
 */
export interface Actor { tenantId: string; userId: string; ip?: string | null }

const notFound = () => new AppError('nao_encontrado', 'Pedido não encontrado.');
const changed = () => new AppError('conflito', 'Este pedido mudou enquanto você olhava. A tela foi atualizada: confira e tente de novo.');

export interface OrderRow {
  id: string; number: number; status: OrderStatus; fulfillment: 'entrega' | 'retirada'; customerName: string;
  areaName: string | null; paymentMethod: 'dinheiro' | 'cartao' | 'pix'; totalCents: number; createdAt: Date; itemCount: number;
  /** Pedido de teste feito pela própria loja: não conta em vendas nem gera taxa. */
  isTest: boolean;
  pixPaid: boolean;
  customerPhone: string | null;
  /** online (vitrine), balcao (PDV) ou mesa (comanda). */
  channel: 'online' | 'balcao' | 'mesa';
  /** Pedido anotado pela IA na conversa do WhatsApp. */
  viaWhatsapp: boolean;
}

/** Início e fim do dia de hoje no fuso da loja. */
export function dayBounds(now: Date, tz: string) {
  const [y, mo, d] = localDate(now, tz).split('-').map(Number);
  return { start: zonedToUtc(y, mo, d, 0, tz), end: zonedToUtc(y, mo, d, 24 * 60, tz) };
}

/**
 * `abertos`: tudo que ainda não terminou (os novos primeiro, depois do mais antigo para o mais novo).
 * `finalizados`: concluídos e cancelados de hoje, do mais recente para o mais antigo.
 */
export async function listOrders(tx: Tx, storeId: string, view: 'abertos' | 'finalizados', tz: string, now: Date): Promise<OrderRow[]> {
  const { start, end } = dayBounds(now, tz);
  const rows = view === 'abertos'
    ? await tx`SELECT o.*, (SELECT p.status = 'pago' FROM order_payments p WHERE p.order_id = o.id AND p.store_id = o.store_id) IS TRUE AS pix_paid, (SELECT coalesce(sum(quantity), 0)::int FROM order_items i WHERE i.order_id = o.id AND i.store_id = o.store_id) AS item_count
        FROM orders o WHERE o.store_id = ${storeId} AND o.status NOT IN ('concluido', 'cancelado', 'aguardando_pagamento') AND NOT o.tab_open
        ORDER BY (o.status = 'novo') DESC, o.created_at LIMIT 200`
    : await tx`SELECT o.*, (SELECT p.status = 'pago' FROM order_payments p WHERE p.order_id = o.id AND p.store_id = o.store_id) IS TRUE AS pix_paid, (SELECT coalesce(sum(quantity), 0)::int FROM order_items i WHERE i.order_id = o.id AND i.store_id = o.store_id) AS item_count
        FROM orders o WHERE o.store_id = ${storeId} AND o.status IN ('concluido', 'cancelado') AND o.created_at >= ${start} AND o.created_at < ${end}
        ORDER BY o.created_at DESC LIMIT 200`;
  return rows.map(o => ({
    id: o.id, number: o.number, status: o.status, fulfillment: o.fulfillment, customerName: o.customer_name, areaName: o.area_name,
    paymentMethod: o.payment_method, totalCents: o.total_cents, createdAt: o.created_at, itemCount: o.item_count, isTest: o.is_test, pixPaid: o.pix_paid, customerPhone: o.customer_phone ?? null, channel: o.channel, viaWhatsapp: o.via_whatsapp === true,
  }));
}

/** Pedido completo para o painel (com telefone inteiro e histórico com quem mudou). */
export async function loadStoreOrder(tx: Tx, storeId: string, id: string) {
  const [own] = await tx`SELECT id, version, tab_open, channel FROM orders WHERE id = ${id} AND store_id = ${storeId}`;
  if (!own) return null;
  const o = await loadTrackedOrder(tx, id);
  if (!o) return null;
  const history = await tx`
    SELECT h.from_status, h.to_status, h.reason, h.created_at, u.full_name
    FROM order_status_history h LEFT JOIN users u ON u.id = h.actor_user_id
    WHERE h.order_id = ${id} AND h.store_id = ${storeId} ORDER BY h.created_at, h.id`;
  return {
    ...o, id, status: o.status as OrderStatus, version: own.version as number, tabOpen: own.tab_open as boolean, channel: own.channel as 'online' | 'balcao' | 'mesa',
    log: history.map(h => ({ from: h.from_status as OrderStatus | null, to: h.to_status as OrderStatus, reason: h.reason as string | null, at: h.created_at as Date, by: h.full_name as string | null })),
  };
}

/** Trava o pedido e confere se ele ainda está na situação que a pessoa viu na tela. */
async function lockOrder(tx: Tx, storeId: string, id: string, seen: OrderStatus) {
  const [o] = await tx<{ id: string; number: number; status: OrderStatus; fulfillment: 'entrega' | 'retirada'; channel: string; subtotal_cents: number; total_cents: number; timezone: string; is_test: boolean; tab_open: boolean }[]>`
    SELECT o.id, o.number, o.status, o.fulfillment, o.channel, o.subtotal_cents, o.total_cents, s.timezone, o.is_test, o.tab_open
    FROM orders o JOIN stores s ON s.id = o.store_id WHERE o.id = ${id} AND o.store_id = ${storeId} FOR UPDATE OF o`;
  if (!o) throw notFound();
  if (o.status !== seen) throw changed();
  if (o.tab_open) throw new AppError('conflito', 'Esta é uma comanda aberta: feche ou cancele pela tela de Mesas e comandas.');
  return o;
}

/** Avança o pedido um passo. Só aceita os próximos passos válidos para entrega ou retirada. */
export async function changeStatus(tx: Tx, storeId: string, a: Actor, id: string, seen: OrderStatus, to: OrderStatus) {
  const o = await lockOrder(tx, storeId, id, seen);
  if (!nextStatuses(o.status, o.fulfillment).includes(to)) throw new AppError('invalido', 'Este passo não é permitido para este pedido.');
  await tx`UPDATE orders SET status = ${to} WHERE id = ${id} AND store_id = ${storeId}`;
  await tx`INSERT INTO order_status_history (tenant_id, store_id, order_id, from_status, to_status, actor_user_id)
    VALUES (${a.tenantId}, ${storeId}, ${id}, ${o.status}, ${to}, ${a.userId})`;
  // Pedido concluído: pontos de fidelidade. Sem taxa por pedido: a plataforma cobra só a mensalidade do plano.
  if (to === 'concluido' && !o.is_test) await creditCompletedOrder(tx, storeId, id);
  await audit(tx, { tenantId: a.tenantId, actorUserId: a.userId, action: 'pedido.status_alterado', targetType: 'order', targetId: id, metadata: { numero: o.number, de: o.status, para: to }, ip: a.ip });
  const queued = await queueOrderAlert(tx, storeId, id, to);
  return { number: o.number, status: to, notifyStore: queued ? storeId : null };
}

/**
 * Passos da cozinha (tela de preparo): confirmado → em preparo → pronto.
 * Entrega fica "Pronto" (o balcão/entregador despacha depois); retirada vai direto para "Pronto para retirar".
 */
export function kitchenNext(status: OrderStatus, fulfillment: 'entrega' | 'retirada'): OrderStatus | null {
  if (status === 'confirmado') return 'em_preparo';
  if (status === 'em_preparo') return fulfillment === 'entrega' ? 'pronto' : 'pronto_retirada';
  return null;
}

export async function kitchenStep(tx: Tx, storeId: string, a: Actor, id: string, seen: OrderStatus) {
  const o = await lockOrder(tx, storeId, id, seen);
  const to = kitchenNext(o.status, o.fulfillment);
  if (!to) throw new AppError('invalido', 'Este pedido não está na cozinha.');
  await tx`UPDATE orders SET status = ${to} WHERE id = ${id} AND store_id = ${storeId}`;
  await tx`INSERT INTO order_status_history (tenant_id, store_id, order_id, from_status, to_status, actor_user_id)
    VALUES (${a.tenantId}, ${storeId}, ${id}, ${o.status}, ${to}, ${a.userId})`;
  await audit(tx, { tenantId: a.tenantId, actorUserId: a.userId, action: 'pedido.status_alterado', targetType: 'order', targetId: id, metadata: { numero: o.number, de: o.status, para: to, cozinha: true }, ip: a.ip });
  const queued = await queueOrderAlert(tx, storeId, id, to);
  return { number: o.number, status: to, notifyStore: queued ? storeId : null };
}

/** Cancela um pedido que ainda não terminou. O motivo é obrigatório e aparece para o cliente. */
export async function cancelOrder(tx: Tx, storeId: string, a: Actor, id: string, seen: OrderStatus, reason: string) {
  const o = await lockOrder(tx, storeId, id, seen);
  if (isFinal(o.status)) throw new AppError('invalido', 'Este pedido já foi finalizado.');
  await tx`UPDATE orders SET status = 'cancelado', cancel_reason = ${reason} WHERE id = ${id} AND store_id = ${storeId}`;
  await syncOrderStock(tx, a, storeId, id);
  await tx`INSERT INTO order_status_history (tenant_id, store_id, order_id, from_status, to_status, actor_user_id, reason)
    VALUES (${a.tenantId}, ${storeId}, ${id}, ${o.status}, 'cancelado', ${a.userId}, ${reason})`;
  // O motivo fica no pedido; a auditoria guarda só o fato (sem texto livre que possa conter dados pessoais).
  await audit(tx, { tenantId: a.tenantId, actorUserId: a.userId, action: 'pedido.cancelado', targetType: 'order', targetId: id, metadata: { numero: o.number, de: o.status }, ip: a.ip });
  const queued = await queueOrderAlert(tx, storeId, id, 'cancelado');
  return { number: o.number, notifyStore: queued ? storeId : null };
}

/**
 * Resumo de hoje no fuso da loja, na MESMA regra dos Relatórios e da Visão geral: não entram teste,
 * cancelado, Pix aguardando pagamento nem comanda ainda aberta (ela entra quando a mesa fecha a conta).
 */
export async function daySummary(tx: Tx, storeId: string, tz: string, now: Date) {
  const { start, end } = dayBounds(now, tz);
  const [r] = await tx`
    SELECT count(*) FILTER (WHERE status <> 'cancelado' AND NOT tab_open)::int AS orders,
           coalesce(sum(total_cents) FILTER (WHERE status <> 'cancelado' AND NOT tab_open), 0)::bigint AS total,
           count(*) FILTER (WHERE status = 'cancelado')::int AS canceled
    FROM orders WHERE store_id = ${storeId} AND NOT is_test AND status <> 'aguardando_pagamento' AND created_at >= ${start} AND created_at < ${end}`;
  const top = await tx<{ name: string; qty: number }[]>`
    SELECT i.name, sum(i.quantity)::int AS qty FROM order_items i JOIN orders o ON o.id = i.order_id AND o.store_id = i.store_id
    WHERE o.store_id = ${storeId} AND NOT o.is_test AND o.status NOT IN ('cancelado', 'aguardando_pagamento') AND NOT o.tab_open AND o.created_at >= ${start} AND o.created_at < ${end}
    GROUP BY i.name ORDER BY qty DESC, i.name LIMIT 5`;
  const total = Number(r.total);
  return { orders: r.orders as number, totalCents: total, averageCents: r.orders ? Math.round(total / r.orders) : 0, canceled: r.canceled as number, top };
}

/**
 * Números para o aviso de pedido novo (consultado a cada poucos segundos pelo painel).
 * `chegadas` só cresce: conta cada vez que um pedido entra em "Recebido" — inclusive o Pix online,
 * que entra quando o pagamento é confirmado (Etapa 6). `ultimo` é o número do pedido que chegou por último.
 * "Parado" conta da criação do pedido; no Pix online, do pagamento.
 */
export async function pulse(tx: Tx, storeId: string, now: Date) {
  const staleBefore = new Date(now.getTime() - STALE_MINUTES * 60_000);
  const [r] = await tx`
    SELECT count(*)::int AS novos,
           count(*) FILTER (WHERE coalesce(p.paid_at, o.created_at) <= ${staleBefore})::int AS parados
    FROM orders o
    -- Pix online: o tempo de espera conta a partir do pagamento (antes disso a loja nem via o pedido).
    LEFT JOIN order_payments p ON p.order_id = o.id AND p.store_id = o.store_id
    WHERE o.store_id = ${storeId} AND o.status = 'novo'`;
  const [c] = await tx`
    SELECT count(*)::int AS chegadas,
           coalesce((SELECT o.number FROM order_status_history h JOIN orders o ON o.id = h.order_id AND o.store_id = h.store_id
                     WHERE h.store_id = ${storeId} AND h.to_status = 'novo' ORDER BY h.created_at DESC, h.id DESC LIMIT 1), 0)::int AS ultimo
    FROM order_status_history WHERE store_id = ${storeId} AND to_status = 'novo'`;
  return { novos: r.novos as number, parados: r.parados as number, ultimo: c.ultimo as number, chegadas: c.chegadas as number };
}

/** Loja do tenant com o que o painel de pedidos precisa. */
export async function storeForOrders(tx: Tx) {
  const [s] = await tx<{ id: string; name: string; slug: string; timezone: string }[]>`
    SELECT id, name, slug, timezone FROM stores WHERE deleted_at IS NULL ORDER BY created_at LIMIT 1`;
  if (!s) throw new AppError('nao_encontrado', 'Loja não encontrada.');
  return s;
}

/** "agora", "há 5 min", "há 1 h 20 min". */
export function waitingLabel(createdAt: Date, now: Date) {
  const min = Math.max(0, Math.floor((now.getTime() - createdAt.getTime()) / 60_000));
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return `há ${h} h${m ? ` ${m} min` : ''}`;
}
