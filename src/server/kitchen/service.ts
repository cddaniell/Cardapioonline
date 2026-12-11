import type { Tx } from '../db';
import type { OrderStatus } from '@/lib/order-status';

/**
 * Tela da cozinha (KDS). Mostra pedidos confirmados e em preparo (não os novos: a loja confirma antes),
 * com itens, adicionais, observações e o aviso de pedido alterado depois de feito.
 * Comandas abertas de mesa não entram (os itens são lançados aos poucos; continuam na impressão).
 * `stationIds`: categorias do cardápio que esta tela prepara (ex.: só Pizzas). Vazio = tudo.
 */
export interface KitchenOrder {
  id: string; number: number; status: OrderStatus; fulfillment: 'entrega' | 'retirada'; channel: 'online' | 'balcao' | 'mesa';
  customerName: string; notes: string; since: Date; editedAt: Date | null; changes: string[];
  items: { name: string; sizeName: string | null; quantity: number; notes: string; options: string[] }[];
  /** Itens de outras estações (quando a tela está filtrada). */
  otherItems: number;
}

export async function kitchenBoard(tx: Tx, storeId: string, stationIds: string[]): Promise<KitchenOrder[]> {
  const orders = await tx`
    SELECT o.id, o.number, o.status, o.fulfillment, o.channel, o.customer_name, o.notes, o.edited_at,
      coalesce((SELECT max(h.created_at) FROM order_status_history h WHERE h.order_id = o.id AND h.store_id = o.store_id AND h.to_status = 'confirmado'), o.created_at) AS since
    FROM orders o
    WHERE o.store_id = ${storeId} AND o.status IN ('confirmado', 'em_preparo') AND NOT o.tab_open
    ORDER BY since, o.number LIMIT 100`;
  if (!orders.length) return [];
  const ids = orders.map(o => o.id as string);
  const items = await tx`
    SELECT i.order_id, i.name, i.size_name, i.quantity, i.notes, p.category_id,
      coalesce((SELECT array_agg(op.option_name ORDER BY op.position) FROM order_item_options op WHERE op.order_item_id = i.id AND op.store_id = i.store_id), '{}') AS options
    FROM order_items i LEFT JOIN products p ON p.id = i.product_id AND p.store_id = i.store_id
    WHERE i.store_id = ${storeId} AND i.order_id = ANY(${ids}::uuid[]) ORDER BY i.position`;
  const changes = await tx`
    SELECT order_id, summary FROM order_changes WHERE store_id = ${storeId} AND order_id = ANY(${ids}::uuid[]) AND kind = 'itens' ORDER BY version`;
  const filter = new Set(stationIds);
  return orders.map(o => {
    const mine = items.filter(i => i.order_id === o.id);
    const shown = filter.size ? mine.filter(i => i.category_id && filter.has(i.category_id)) : mine;
    return {
      id: o.id, number: o.number, status: o.status, fulfillment: o.fulfillment, channel: o.channel, customerName: o.customer_name, notes: o.notes,
      since: o.since, editedAt: o.edited_at, changes: changes.filter(c => c.order_id === o.id).map(c => c.summary as string),
      items: shown.map(i => ({ name: i.name, sizeName: i.size_name, quantity: i.quantity, notes: i.notes, options: i.options as string[] })),
      otherItems: mine.length - shown.length,
    };
  }).filter(o => o.items.length > 0);
}

/** Categorias do cardápio, para escolher a estação desta tela. */
export async function stations(tx: Tx, storeId: string) {
  return tx<{ id: string; name: string }[]>`SELECT id, name FROM menu_categories WHERE store_id = ${storeId} AND archived_at IS NULL ORDER BY position, name`;
}
