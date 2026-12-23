import { syncOrderStock } from '@/server/stock/service';
import { createHash, randomUUID } from 'node:crypto';
import type { Tx } from '../db';
import { AppError } from '../errors';
import { audit } from '../audit';
import { loadStoreForStaff } from '../storefront/service';
import { priceCart, type PricedLine } from '@/lib/cart';
import type { CartSelection } from '@/lib/cart';
import type { CounterSaleInput } from '@/lib/pos-validation';

/**
 * PDV (venda no balcão) e mesas com comanda. Rodam com `withTenant` (RLS) e filtram por `store_id`.
 *
 * Regras:
 * - Preços recalculados com o cardápio do banco (mesma regra da vitrine). Produto indisponível não vende.
 * - Balcão e mesa NÃO contam no limite de pedidos do plano (só o canal online conta).
 * - Venda do balcão: sai concluída (pagou no caixa) ou vai para a fila de Pedidos ("mandar para a cozinha").
 * - Comanda: um pedido do canal 'mesa', aberto enquanto recebe itens; uma comanda aberta por mesa.
 *   Ao fechar, recebe a forma de pagamento e vira 'concluido'. Mesas só funcionam com o módulo ligado.
 */
export interface Actor { tenantId: string; userId: string; ip?: string | null }

const notFound = (what = 'Comanda') => new AppError('nao_encontrado', `${what} não encontrada.`);

export async function staffMenu(tx: Tx, storeId: string) {
  const store = await loadStoreForStaff(tx, storeId);
  if (!store) throw notFound('Loja');
  return store;
}

export async function insertLines(tx: Tx, a: Actor, storeId: string, orderId: string, lines: PricedLine[], startAt: number) {
  for (const [i, l] of lines.entries()) {
    const [it] = await tx`
      INSERT INTO order_items (tenant_id, store_id, order_id, product_id, name, size_name, unit_price_cents, quantity, line_total_cents, notes, position)
      VALUES (${a.tenantId}, ${storeId}, ${orderId}, ${l.productId}, ${l.name}, ${l.sizeName}, ${l.unitCents}, ${l.quantity}, ${l.lineCents}, ${l.notes}, ${startAt + i})
      RETURNING id`;
    for (const [k, op] of l.options.entries())
      await tx`INSERT INTO order_item_options (tenant_id, store_id, order_item_id, group_name, option_name, price_cents, position, product_id)
        VALUES (${a.tenantId}, ${storeId}, ${it.id}, ${op.groupName}, ${op.optionName}, ${op.priceCents}, ${k + 1}, ${op.productId})`;
  }
}

async function nextNumber(tx: Tx, storeId: string) {
  const [r] = await tx`UPDATE stores SET order_seq = order_seq + 1 WHERE id = ${storeId} AND deleted_at IS NULL RETURNING order_seq`;
  if (!r) throw notFound('Loja');
  return r.order_seq as number;
}

export function price(store: Awaited<ReturnType<typeof staffMenu>>, items: CartSelection[]) {
  const r = priceCart({ ...store, areas: [] }, items, 'retirada', null);
  if (!r.ok) throw new AppError('conflito', r.error);
  return r.value;
}

// PDV ---------------------------------------------------------------------------------------

export async function createCounterSale(tx: Tx, storeId: string, a: Actor, d: CounterSaleInput) {
  await tx`SELECT 1 FROM stores WHERE id = ${storeId} FOR UPDATE`;
  const { idempotencyKey: _k, ...rest } = d;
  const hash = createHash('sha256').update(JSON.stringify(rest)).digest('hex');
  const [dup] = await tx`SELECT id, number, request_hash FROM orders WHERE store_id = ${storeId} AND idempotency_key = ${d.idempotencyKey}`;
  if (dup) {
    if (dup.request_hash !== hash) throw new AppError('conflito', 'Esta venda já foi registrada com outros itens. Atualize a tela.');
    return { orderId: dup.id as string, number: dup.number as number, created: false };
  }
  const store = await staffMenu(tx, storeId);
  const t = price(store, d.items);
  if (t.totalCents !== d.expectedTotalCents) throw new AppError('conflito', 'Os preços do cardápio mudaram. Confira a venda antes de registrar.');
  if (d.payment === 'dinheiro' && d.changeFor !== null && d.changeFor < t.totalCents) throw new AppError('invalido', 'O valor recebido precisa ser maior que o total.');

  const number = await nextNumber(tx, storeId);
  const status = d.sendToKitchen ? 'confirmado' : 'concluido';
  const [o] = await tx`
    INSERT INTO orders (tenant_id, store_id, number, channel, fulfillment, customer_name, customer_phone, payment_method, change_for_cents, notes,
      subtotal_cents, delivery_fee_cents, total_cents, eta_minutes, idempotency_key, request_hash, status, created_by)
    VALUES (${a.tenantId}, ${storeId}, ${number}, 'balcao', 'retirada', ${d.customerName}, ${d.phone}, ${d.payment}, ${d.payment === 'dinheiro' ? d.changeFor : null}, ${d.notes},
      ${t.subtotalCents}, 0, ${t.totalCents}, ${d.sendToKitchen ? store.pickupEta : null}, ${d.idempotencyKey}, ${hash}, ${status}, ${a.userId})
    RETURNING id`;
  await insertLines(tx, a, storeId, o.id, t.lines, 1);
  await syncOrderStock(tx, a, storeId, o.id);
  await tx`INSERT INTO order_status_history (tenant_id, store_id, order_id, from_status, to_status, actor_user_id) VALUES (${a.tenantId}, ${storeId}, ${o.id}, NULL, ${status}, ${a.userId})`;
  await audit(tx, { tenantId: a.tenantId, actorUserId: a.userId, action: 'pdv.venda', targetType: 'order', targetId: o.id, metadata: { numero: number, total: t.totalCents, pagamento: d.payment, cozinha: d.sendToKitchen }, ip: a.ip });
  return { orderId: o.id as string, number, created: true, totalCents: t.totalCents };
}

/** Vendas do balcão de hoje (para o rodapé do PDV). */
export async function counterSalesToday(tx: Tx, storeId: string, start: Date, end: Date) {
  const [r] = await tx`
    SELECT count(*)::int AS n, coalesce(sum(total_cents), 0)::int AS total,
      coalesce(sum(total_cents) FILTER (WHERE payment_method = 'dinheiro'), 0)::int AS dinheiro,
      coalesce(sum(total_cents) FILTER (WHERE payment_method = 'cartao'), 0)::int AS cartao,
      coalesce(sum(total_cents) FILTER (WHERE payment_method = 'pix'), 0)::int AS pix
    FROM orders WHERE store_id = ${storeId} AND channel = 'balcao' AND status <> 'cancelado' AND created_at >= ${start} AND created_at < ${end}`;
  return { count: r.n as number, totalCents: r.total as number, byPayment: { dinheiro: r.dinheiro as number, cartao: r.cartao as number, pix: r.pix as number } };
}

// Mesas -------------------------------------------------------------------------------------

export async function tablesEnabled(tx: Tx, storeId: string) {
  const [s] = await tx`SELECT tables_enabled FROM stores WHERE id = ${storeId}`;
  return !!s?.tables_enabled;
}

export async function setTablesEnabled(tx: Tx, storeId: string, a: Actor, on: boolean) {
  if (!on) {
    const [{ n }] = await tx`SELECT count(*)::int AS n FROM orders WHERE store_id = ${storeId} AND tab_open`;
    if (n > 0) throw new AppError('conflito', `Há ${n} comanda(s) aberta(s). Feche ou cancele antes de desligar as mesas.`);
  }
  const r = await tx`UPDATE stores SET tables_enabled = ${on} WHERE id = ${storeId} AND deleted_at IS NULL`;
  if (r.count === 0) throw notFound('Loja');
  await audit(tx, { tenantId: a.tenantId, actorUserId: a.userId, action: on ? 'mesas.ligadas' : 'mesas.desligadas', targetType: 'store', targetId: storeId, ip: a.ip });
}

export interface TableRow {
  id: string; name: string;
  tab: { orderId: string; number: number; label: string; totalCents: number; items: number; openedAt: Date } | null;
}

export async function listTables(tx: Tx, storeId: string): Promise<TableRow[]> {
  const rows = await tx`
    SELECT t.id, t.name, o.id AS order_id, o.number, o.customer_name, o.total_cents, o.created_at,
      (SELECT coalesce(sum(quantity), 0)::int FROM order_items i WHERE i.order_id = o.id AND i.store_id = o.store_id) AS items
    FROM store_tables t LEFT JOIN orders o ON o.table_id = t.id AND o.store_id = t.store_id AND o.tab_open
    WHERE t.store_id = ${storeId} AND t.archived_at IS NULL ORDER BY t.position, t.name`;
  return rows.map(r => ({
    id: r.id, name: r.name,
    tab: r.order_id ? { orderId: r.order_id, number: r.number, label: r.customer_name, totalCents: r.total_cents, items: r.items, openedAt: r.created_at } : null,
  }));
}

/** Salva a lista de mesas. Mesa removida é arquivada (não pode ter comanda aberta). */
export async function saveTables(tx: Tx, storeId: string, a: Actor, list: { id?: string; name: string }[]) {
  const names = list.map(t => t.name.toLocaleLowerCase('pt-BR'));
  if (new Set(names).size !== names.length) throw new AppError('invalido', 'Há mesas com o mesmo nome.');
  const old = await tx<{ id: string }[]>`SELECT id FROM store_tables WHERE store_id = ${storeId} AND archived_at IS NULL FOR UPDATE`;
  for (const t of list) if (t.id && !old.some(o => o.id === t.id)) throw new AppError('invalido', 'Mesa inválida.');
  const keep = new Set(list.filter(t => t.id).map(t => t.id!));
  const removed = old.filter(o => !keep.has(o.id)).map(o => o.id);
  if (removed.length) {
    const [{ n }] = await tx`SELECT count(*)::int AS n FROM orders WHERE table_id = ANY(${removed}::uuid[]) AND tab_open`;
    if (n > 0) throw new AppError('conflito', 'Não dá para remover mesa com comanda aberta.');
    await tx`UPDATE store_tables SET archived_at = now() WHERE id = ANY(${removed}::uuid[])`;
  }
  for (const [i, t] of list.entries()) {
    if (t.id) await tx`UPDATE store_tables SET name = ${t.name}, position = ${i + 1} WHERE id = ${t.id} AND store_id = ${storeId}`;
    else await tx`INSERT INTO store_tables (tenant_id, store_id, name, position) VALUES (${a.tenantId}, ${storeId}, ${t.name}, ${i + 1})`;
  }
  await audit(tx, { tenantId: a.tenantId, actorUserId: a.userId, action: 'mesas.alteradas', targetType: 'store', targetId: storeId, metadata: { mesas: list.length }, ip: a.ip });
}

async function requireTablesOn(tx: Tx, storeId: string) {
  if (!(await tablesEnabled(tx, storeId))) throw new AppError('recurso_indisponivel', 'Mesas e comandas estão desligadas. Ligue em Mesas e comandas.');
}

export async function openTab(tx: Tx, storeId: string, a: Actor, tableId: string, label: string) {
  await requireTablesOn(tx, storeId);
  const [t] = await tx`SELECT id, name FROM store_tables WHERE id = ${tableId} AND store_id = ${storeId} AND archived_at IS NULL FOR UPDATE`;
  if (!t) throw notFound('Mesa');
  const [open] = await tx`SELECT id FROM orders WHERE table_id = ${tableId} AND tab_open`;
  if (open) return { orderId: open.id as string, created: false };
  await tx`SELECT 1 FROM stores WHERE id = ${storeId} FOR UPDATE`;
  const number = await nextNumber(tx, storeId);
  const name = label.trim().length >= 2 ? label.trim().slice(0, 80) : t.name.length >= 2 ? t.name : `Mesa ${t.name}`;
  const [o] = await tx`
    INSERT INTO orders (tenant_id, store_id, number, channel, fulfillment, customer_name, payment_method, subtotal_cents, delivery_fee_cents, total_cents,
      idempotency_key, request_hash, status, table_id, tab_open, created_by)
    VALUES (${a.tenantId}, ${storeId}, ${number}, 'mesa', 'retirada', ${name}, 'dinheiro', 0, 0, 0, ${randomUUID()}, 'comanda', 'confirmado', ${tableId}, true, ${a.userId})
    RETURNING id`;
  await tx`INSERT INTO order_status_history (tenant_id, store_id, order_id, from_status, to_status, actor_user_id) VALUES (${a.tenantId}, ${storeId}, ${o.id}, NULL, 'confirmado', ${a.userId})`;
  await audit(tx, { tenantId: a.tenantId, actorUserId: a.userId, action: 'mesas.comanda_aberta', targetType: 'order', targetId: o.id, metadata: { numero: number, mesa: t.name }, ip: a.ip });
  return { orderId: o.id as string, created: true };
}

async function lockTab(tx: Tx, storeId: string, orderId: string) {
  const [o] = await tx<{ id: string; number: number; subtotal_cents: number; table_id: string }[]>`
    SELECT id, number, subtotal_cents, table_id FROM orders WHERE id = ${orderId} AND store_id = ${storeId} AND tab_open FOR UPDATE`;
  if (!o) throw new AppError('conflito', 'Esta comanda já foi fechada ou não existe. A tela foi atualizada.');
  return o;
}

async function recalc(tx: Tx, orderId: string) {
  await tx`UPDATE orders SET subtotal_cents = s.v, total_cents = s.v
    FROM (SELECT coalesce(sum(line_total_cents), 0)::int AS v FROM order_items WHERE order_id = ${orderId}) s WHERE id = ${orderId}`;
}

export async function addToTab(tx: Tx, storeId: string, a: Actor, orderId: string, items: CartSelection[]) {
  await requireTablesOn(tx, storeId);
  const o = await lockTab(tx, storeId, orderId);
  const t = price(await staffMenu(tx, storeId), items);
  const [{ p }] = await tx`SELECT coalesce(max(position), 0)::int AS p FROM order_items WHERE order_id = ${orderId}`;
  await insertLines(tx, a, storeId, orderId, t.lines, p + 1);
  await syncOrderStock(tx, a, storeId, orderId);
  await recalc(tx, orderId);
  await audit(tx, { tenantId: a.tenantId, actorUserId: a.userId, action: 'mesas.itens_lancados', targetType: 'order', targetId: orderId, metadata: { numero: o.number, valor: t.subtotalCents }, ip: a.ip });
  return { addedCents: t.subtotalCents };
}

export async function removeTabItem(tx: Tx, storeId: string, a: Actor, orderId: string, itemId: string) {
  const o = await lockTab(tx, storeId, orderId);
  const [it] = await tx`DELETE FROM order_items WHERE id = ${itemId} AND order_id = ${orderId} AND store_id = ${storeId} RETURNING name, line_total_cents`;
  if (!it) throw notFound('Item');
  await recalc(tx, orderId);
  await syncOrderStock(tx, a, storeId, orderId);
  await audit(tx, { tenantId: a.tenantId, actorUserId: a.userId, action: 'mesas.item_removido', targetType: 'order', targetId: orderId, metadata: { numero: o.number, item: it.name, valor: it.line_total_cents }, ip: a.ip });
}

export async function closeTab(tx: Tx, storeId: string, a: Actor, orderId: string, payment: 'dinheiro' | 'cartao' | 'pix', changeFor: number | null) {
  const o = await lockTab(tx, storeId, orderId);
  if (o.subtotal_cents === 0) throw new AppError('invalido', 'A comanda está vazia. Lance itens ou cancele a comanda.');
  if (payment === 'dinheiro' && changeFor !== null && changeFor < o.subtotal_cents) throw new AppError('invalido', 'O valor recebido precisa ser maior que o total.');
  await tx`UPDATE orders SET tab_open = false, status = 'concluido', payment_method = ${payment}, change_for_cents = ${payment === 'dinheiro' ? changeFor : null} WHERE id = ${orderId}`;
  await tx`INSERT INTO order_status_history (tenant_id, store_id, order_id, from_status, to_status, actor_user_id) VALUES (${a.tenantId}, ${storeId}, ${orderId}, 'confirmado', 'concluido', ${a.userId})`;
  await audit(tx, { tenantId: a.tenantId, actorUserId: a.userId, action: 'mesas.comanda_fechada', targetType: 'order', targetId: orderId, metadata: { numero: o.number, total: o.subtotal_cents, pagamento: payment }, ip: a.ip });
  return { number: o.number, totalCents: o.subtotal_cents };
}

export async function cancelTab(tx: Tx, storeId: string, a: Actor, orderId: string, reason: string) {
  const o = await lockTab(tx, storeId, orderId);
  await tx`UPDATE orders SET tab_open = false, status = 'cancelado', cancel_reason = ${reason} WHERE id = ${orderId}`;
  await syncOrderStock(tx, a, storeId, orderId);
  await tx`INSERT INTO order_status_history (tenant_id, store_id, order_id, from_status, to_status, actor_user_id, reason) VALUES (${a.tenantId}, ${storeId}, ${orderId}, 'confirmado', 'cancelado', ${a.userId}, ${reason})`;
  await audit(tx, { tenantId: a.tenantId, actorUserId: a.userId, action: 'mesas.comanda_cancelada', targetType: 'order', targetId: orderId, metadata: { numero: o.number }, ip: a.ip });
}

export async function loadTab(tx: Tx, storeId: string, orderId: string) {
  const [o] = await tx`
    SELECT o.id, o.number, o.customer_name, o.total_cents, o.tab_open, o.status, o.created_at, t.name AS table_name
    FROM orders o JOIN store_tables t ON t.id = o.table_id AND t.store_id = o.store_id
    WHERE o.id = ${orderId} AND o.store_id = ${storeId} AND o.channel = 'mesa'`;
  if (!o) return null;
  const items = await tx`
    SELECT i.id, i.name, i.size_name, i.quantity, i.line_total_cents, i.notes,
      coalesce((SELECT string_agg(op.option_name, ', ' ORDER BY op.position) FROM order_item_options op WHERE op.order_item_id = i.id AND op.store_id = i.store_id), '') AS options
    FROM order_items i WHERE i.order_id = ${orderId} AND i.store_id = ${storeId} ORDER BY i.position`;
  return {
    id: o.id as string, number: o.number as number, label: o.customer_name as string, tableName: o.table_name as string, totalCents: o.total_cents as number,
    open: o.tab_open as boolean, status: o.status as string, openedAt: o.created_at as Date,
    items: items.map(i => ({ id: i.id as string, name: i.name as string, sizeName: i.size_name as string | null, quantity: i.quantity as number, lineTotalCents: i.line_total_cents as number, notes: i.notes as string, options: i.options as string })),
  };
}
