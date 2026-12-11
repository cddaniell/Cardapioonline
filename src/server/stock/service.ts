import type { Tx } from '@/server/db';
import { audit } from '@/server/audit';
import { AppError } from '@/server/errors';

/**
 * Estoque simples por produto. Cada pedido tem uma única regra: o que já foi baixado para ele
 * (soma das movimentações "venda" e "estorno") deve bater com o que ele precisa agora —
 * itens do pedido + produtos escolhidos nas etapas de combo; zero se o pedido foi cancelado.
 * `syncOrderStock` acerta a diferença, então serve para pedido novo, comanda que muda e cancelamento.
 */
export interface StockActor { tenantId: string; userId: string | null; ip?: string | null }
export type ManualKind = 'entrada' | 'ajuste' | 'perda';

/** Quantidade de cada produto controlado que o pedido usa agora. */
async function orderNeeds(tx: Tx, orderId: string) {
  const rows = await tx<{ product_id: string; qty: number }[]>`
    WITH o AS (SELECT id, store_id, status FROM orders WHERE id = ${orderId}),
    used AS (
      SELECT i.product_id, i.quantity AS qty FROM order_items i JOIN o ON o.id = i.order_id AND o.store_id = i.store_id WHERE i.product_id IS NOT NULL
      UNION ALL
      SELECT op.product_id, i.quantity FROM order_item_options op
        JOIN order_items i ON i.id = op.order_item_id AND i.store_id = op.store_id
        JOIN o ON o.id = i.order_id AND o.store_id = i.store_id
      WHERE op.product_id IS NOT NULL)
    SELECT u.product_id, CASE WHEN (SELECT status FROM o) = 'cancelado' THEN 0 ELSE sum(u.qty) END::int AS qty
    FROM used u JOIN products p ON p.id = u.product_id AND p.store_id = (SELECT store_id FROM o)
    WHERE p.stock_tracked
    GROUP BY u.product_id`;
  return new Map(rows.map(r => [r.product_id, r.qty]));
}

/**
 * Acerta o estoque do pedido. `strict` (cardápio online): recusa se faltar; senão (balcão e mesa)
 * baixa o que houver, sem ficar negativo — a venda já aconteceu no balcão.
 */
export async function syncOrderStock(tx: Tx, a: StockActor, storeId: string, orderId: string, opts: { strict?: boolean } = {}) {
  const need = await orderNeeds(tx, orderId);
  const done = await tx<{ product_id: string; qty: number }[]>`
    SELECT product_id, (-sum(quantity))::int AS qty FROM stock_movements WHERE order_id = ${orderId} AND store_id = ${storeId} GROUP BY product_id`;
  const delta = new Map<string, number>();
  for (const [id, q] of need) delta.set(id, q);
  for (const d of done) delta.set(d.product_id, (delta.get(d.product_id) ?? 0) - d.qty);
  // Ordem fixa evita travamento entre dois pedidos mexendo nos mesmos produtos.
  for (const id of [...delta.keys()].sort()) {
    const want = delta.get(id)!;
    if (!want) continue;
    const [p] = await tx<{ name: string; stock_qty: number; stock_tracked: boolean }[]>`
      SELECT name, stock_qty, stock_tracked FROM products WHERE id = ${id} AND store_id = ${storeId} FOR UPDATE`;
    if (!p) continue;
    let change = -want; // want > 0: baixar; want < 0: devolver
    if (want > 0 && p.stock_qty < want) {
      if (opts.strict) throw new AppError('conflito', p.stock_qty === 0 ? `${p.name} esgotou.` : `Só restam ${p.stock_qty} de ${p.name}. Ajuste a quantidade no carrinho.`);
      change = -p.stock_qty;
    }
    if (!change) continue;
    await move(tx, a, storeId, id, change, change < 0 ? 'venda' : 'estorno', orderId, '');
  }
}

async function move(tx: Tx, a: StockActor, storeId: string, productId: string, change: number, kind: ManualKind | 'venda' | 'estorno', orderId: string | null, note: string) {
  const [r] = await tx<{ stock_qty: number; sold_out_by_stock: boolean; is_available: boolean }[]>`
    UPDATE products SET stock_qty = stock_qty + ${change} WHERE id = ${productId} AND store_id = ${storeId}
    RETURNING stock_qty, sold_out_by_stock, is_available`;
  await tx`INSERT INTO stock_movements (tenant_id, store_id, product_id, order_id, kind, quantity, balance_after, note, created_by)
    VALUES (${a.tenantId}, ${storeId}, ${productId}, ${orderId}, ${kind}, ${change}, ${r.stock_qty}, ${note}, ${a.userId})`;
  await refreshAvailability(tx, storeId, productId, r);
}

/** Zerou: esgota (lembrando que foi o estoque). Voltou a ter: libera, só se foi o estoque que esgotou. */
async function refreshAvailability(tx: Tx, storeId: string, productId: string, r: { stock_qty: number; sold_out_by_stock: boolean; is_available: boolean }) {
  if (r.stock_qty === 0 && r.is_available)
    await tx`UPDATE products SET is_available = false, sold_out_by_stock = true WHERE id = ${productId} AND store_id = ${storeId} AND stock_tracked`;
  else if (r.stock_qty > 0 && r.sold_out_by_stock)
    await tx`UPDATE products SET is_available = true, sold_out_by_stock = false WHERE id = ${productId} AND store_id = ${storeId}`;
}

export interface StockRow {
  id: string; name: string; category: string; kind: 'produto' | 'combo'; stock_tracked: boolean; stock_qty: number; stock_min: number;
  is_available: boolean; sold_out_by_stock: boolean; sold_7d: number;
}

export async function listStock(tx: Tx, storeId: string) {
  return tx<StockRow[]>`
    SELECT p.id, p.name, c.name AS category, p.kind, p.stock_tracked, p.stock_qty, p.stock_min, p.is_available, p.sold_out_by_stock,
      coalesce((SELECT (-sum(m.quantity))::int FROM stock_movements m WHERE m.product_id = p.id AND m.store_id = p.store_id
        AND m.kind IN ('venda', 'estorno') AND m.created_at > now() - interval '7 days'), 0) AS sold_7d
    FROM products p JOIN menu_categories c ON c.id = p.category_id AND c.store_id = p.store_id
    WHERE p.store_id = ${storeId} AND p.archived_at IS NULL AND p.kind = 'produto'
    ORDER BY p.stock_tracked DESC, c.position, p.position, p.name`;
}

/** Ligar/desligar o controle e o mínimo para alerta. Ao ligar, informa a quantidade que tem agora. */
export async function setTracking(tx: Tx, a: StockActor, storeId: string, productId: string, d: { tracked: boolean; qty: number | null; min: number }) {
  const [p] = await tx<{ stock_tracked: boolean; stock_qty: number; kind: string; sold_out_by_stock: boolean; is_available: boolean }[]>`
    SELECT stock_tracked, stock_qty, kind, sold_out_by_stock, is_available FROM products WHERE id = ${productId} AND store_id = ${storeId} AND archived_at IS NULL FOR UPDATE`;
  if (!p) throw new AppError('nao_encontrado', 'Produto não encontrado.');
  if (p.kind === 'combo') throw new AppError('invalido', 'Combo não tem estoque próprio: controle os produtos que entram nele.');
  if (!d.tracked) {
    await tx`UPDATE products SET stock_tracked = false, stock_min = ${d.min},
        is_available = CASE WHEN sold_out_by_stock THEN true ELSE is_available END, sold_out_by_stock = false
      WHERE id = ${productId} AND store_id = ${storeId}`;
  } else {
    await tx`UPDATE products SET stock_tracked = true, stock_min = ${d.min} WHERE id = ${productId} AND store_id = ${storeId}`;
    if (d.qty !== null && d.qty !== p.stock_qty) await move(tx, a, storeId, productId, d.qty - p.stock_qty, 'ajuste', null, p.stock_tracked ? 'Contagem' : 'Início do controle');
    else {
      const [r] = await tx<{ stock_qty: number; sold_out_by_stock: boolean; is_available: boolean }[]>`SELECT stock_qty, sold_out_by_stock, is_available FROM products WHERE id = ${productId}`;
      await refreshAvailability(tx, storeId, productId, r);
    }
  }
  await audit(tx, { tenantId: a.tenantId, actorUserId: a.userId, action: 'estoque.controle', targetType: 'product', targetId: productId, metadata: { ligado: d.tracked, minimo: d.min }, ip: a.ip ?? null });
}

/** Entrada (compra), ajuste (contagem: informa o total) ou perda (quebra, vencido). */
export async function manualMove(tx: Tx, a: StockActor, storeId: string, productId: string, kind: ManualKind, qty: number, note: string) {
  const [p] = await tx<{ stock_qty: number; stock_tracked: boolean; name: string }[]>`
    SELECT stock_qty, stock_tracked, name FROM products WHERE id = ${productId} AND store_id = ${storeId} AND archived_at IS NULL FOR UPDATE`;
  if (!p) throw new AppError('nao_encontrado', 'Produto não encontrado.');
  if (!p.stock_tracked) throw new AppError('invalido', `Ligue o controle de estoque de ${p.name} primeiro.`);
  const change = kind === 'entrada' ? qty : kind === 'perda' ? -qty : qty - p.stock_qty;
  if (kind === 'perda' && qty > p.stock_qty) throw new AppError('invalido', `Só há ${p.stock_qty} de ${p.name} no estoque.`);
  if (p.stock_qty + change > 1_000_000) throw new AppError('invalido', 'Quantidade grande demais.');
  if (!change) return p.stock_qty;
  await move(tx, a, storeId, productId, change, kind, null, note);
  await audit(tx, { tenantId: a.tenantId, actorUserId: a.userId, action: `estoque.${kind}`, targetType: 'product', targetId: productId, metadata: { quantidade: change }, ip: a.ip ?? null });
  return p.stock_qty + change;
}

export async function recentMovements(tx: Tx, storeId: string, limit = 30) {
  return tx<{ id: string; product: string; kind: string; quantity: number; balance_after: number; note: string; order_number: number | null; created_at: Date }[]>`
    SELECT m.id, p.name AS product, m.kind, m.quantity, m.balance_after, m.note, o.number AS order_number, m.created_at
    FROM stock_movements m JOIN products p ON p.id = m.product_id AND p.store_id = m.store_id
    LEFT JOIN orders o ON o.id = m.order_id AND o.store_id = m.store_id
    WHERE m.store_id = ${storeId} ORDER BY m.created_at DESC, m.id LIMIT ${limit}`;
}

/** Produtos controlados no mínimo ou abaixo (para o aviso no painel). */
export async function lowStock(tx: Tx, storeId: string) {
  return tx<{ id: string; name: string; stock_qty: number; stock_min: number }[]>`
    SELECT id, name, stock_qty, stock_min FROM products
    WHERE store_id = ${storeId} AND archived_at IS NULL AND stock_tracked AND stock_qty <= stock_min
    ORDER BY stock_qty, name`;
}
