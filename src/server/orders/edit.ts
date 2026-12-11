import { syncOrderStock } from '@/server/stock/service';
import type { Tx } from '../db';
import { AppError } from '../errors';
import { audit } from '../audit';
import { insertLines, price, staffMenu } from '../pos/service';
import { formatCents } from '@/lib/money';
import { isFinal, type OrderStatus } from '@/lib/order-status';
import type { CartSelection } from '@/lib/cart';
import type { EditAddress, EditCustomer, EditPayment, EditValues } from '@/lib/order-edit-validation';

/**
 * Edição de pedido pela loja (P1-1 da auditoria). Rodam com `withTenant` (RLS) e filtram por `store_id`.
 *
 * Regras:
 * - Só pedido em andamento: não dá para editar concluído, cancelado, Pix esperando pagamento nem comanda aberta
 *   (a comanda tem a própria tela).
 * - Cada pedido tem uma versão. A tela manda a versão que viu; se outra pessoa salvou antes, recusa
 *   ("salvar por cima" apagaria a alteração da outra pessoa).
 * - Preço de item novo vem do cardápio do banco. Item que já estava mantém o preço da hora do pedido.
 * - Pix online já pago: o valor e a forma de pagamento ficam travados (o cliente já pagou aquele valor).
 * - Toda alteração fica em `order_changes` (o que mudou, motivo, total antes e depois) e na auditoria
 *   (sem nome, telefone ou endereço do cliente).
 * - O estoque acompanha: item a mais baixa, item a menos devolve.
 */
export interface Actor { tenantId: string; userId: string; ip?: string | null }
type Kind = 'itens' | 'valores' | 'pagamento' | 'entrega' | 'cliente';

interface Locked {
  id: string; number: number; status: OrderStatus; channel: 'online' | 'balcao' | 'mesa'; fulfillment: 'entrega' | 'retirada';
  version: number; tab_open: boolean; payment_method: 'dinheiro' | 'cartao' | 'pix'; change_for_cents: number | null;
  subtotal_cents: number; delivery_fee_cents: number; discount_cents: number; surcharge_cents: number; total_cents: number;
  pix_paid: boolean;
}

const stale = () => new AppError('conflito', 'Outra pessoa alterou este pedido agora há pouco. A tela foi atualizada: confira e faça de novo.');

/** Motivo de não poder editar, ou null se pode. Usado também pela tela para esconder os botões. */
export function editBlock(o: { status: OrderStatus; tabOpen: boolean }) {
  if (o.tabOpen) return 'Comanda aberta: lance ou tire itens pela tela de Mesas e comandas.';
  if (o.status === 'aguardando_pagamento') return 'O cliente ainda não pagou o Pix. Espere o pagamento ou cancele o pedido.';
  if (isFinal(o.status)) return o.status === 'cancelado' ? 'Pedido cancelado não pode ser editado.' : 'Pedido concluído não pode ser editado.';
  return null;
}

async function lock(tx: Tx, storeId: string, id: string, version: number) {
  const [o] = await tx<Locked[]>`
    SELECT o.id, o.number, o.status, o.channel, o.fulfillment, o.version, o.tab_open, o.payment_method, o.change_for_cents,
      o.subtotal_cents, o.delivery_fee_cents, o.discount_cents, o.surcharge_cents, o.total_cents,
      EXISTS (SELECT 1 FROM order_payments p WHERE p.order_id = o.id AND p.store_id = o.store_id AND p.status = 'pago') AS pix_paid
    FROM orders o WHERE o.id = ${id} AND o.store_id = ${storeId} FOR UPDATE OF o`;
  if (!o) throw new AppError('nao_encontrado', 'Pedido não encontrado.');
  const block = editBlock({ status: o.status, tabOpen: o.tab_open });
  if (block) throw new AppError('conflito', block);
  if (o.version !== version) throw stale();
  return o;
}

/**
 * Faz a alteração e fecha a conta: recalcula subtotal e total, confere Pix pago e troco,
 * sobe a versão, ajusta o estoque e grava o histórico.
 */
async function edit(tx: Tx, storeId: string, a: Actor, id: string, version: number, kind: Kind,
  change: (o: Locked) => Promise<{ summary: string; reason?: string; items?: boolean }>) {
  const o = await lock(tx, storeId, id, version);
  const r = await change(o);
  const [n] = await tx<{ subtotal_cents: number; delivery_fee_cents: number; discount_cents: number; surcharge_cents: number; payment_method: string; change_for_cents: number | null }[]>`
    SELECT (SELECT coalesce(sum(line_total_cents), 0)::int FROM order_items WHERE order_id = ${id} AND store_id = ${storeId}) AS subtotal_cents,
      delivery_fee_cents, discount_cents, surcharge_cents, payment_method, change_for_cents
    FROM orders WHERE id = ${id} AND store_id = ${storeId}`;
  const total = checkTotal(o, n.subtotal_cents + n.delivery_fee_cents - n.discount_cents + n.surcharge_cents, n.discount_cents);
  let summary = r.summary;
  // Troco que ficou menor que o novo total não serve mais: apaga e avisa.
  let changeFor = n.change_for_cents;
  if (n.payment_method === 'dinheiro' && changeFor !== null && changeFor < total) {
    changeFor = null;
    summary += ' Troco apagado (ficou menor que o novo total): confirme com o cliente.';
  }
  await tx`UPDATE orders SET subtotal_cents = ${n.subtotal_cents}, total_cents = ${total}, change_for_cents = ${changeFor},
    version = version + 1, edited_at = now() WHERE id = ${id} AND store_id = ${storeId}`;
  if (r.items) await syncOrderStock(tx, a, storeId, id);
  await tx`INSERT INTO order_changes (tenant_id, store_id, order_id, version, actor_user_id, kind, summary, reason, before_total_cents, after_total_cents)
    VALUES (${a.tenantId}, ${storeId}, ${id}, ${o.version + 1}, ${a.userId}, ${kind}, ${summary.slice(0, 500)}, ${r.reason ?? ''}, ${o.total_cents}, ${total})`;
  await audit(tx, { tenantId: a.tenantId, actorUserId: a.userId, action: 'pedido.editado', targetType: 'order', targetId: id,
    metadata: { numero: o.number, tipo: kind, versao: o.version + 1, antes: o.total_cents, depois: total }, ip: a.ip });
  return { number: o.number, version: o.version + 1, totalCents: total, summary };
}

/** Total novo: nunca negativo e, se o Pix online já foi pago, igual ao que o cliente pagou. */
function checkTotal(o: Locked, total: number, discount: number) {
  if (total < 0) throw new AppError('invalido', `O desconto passou do valor do pedido. O máximo agora é ${formatCents(discount + total)}.`);
  if (o.pix_paid && total !== o.total_cents)
    throw new AppError('conflito', `Este pedido já foi pago por Pix (${formatCents(o.total_cents)}). Não dá para mudar o valor: para trocar itens, cancele (o Pix volta para o cliente) e faça um pedido novo.`);
  return total;
}

const itemLabel = (i: { name: string; size_name: string | null }) => `${i.name}${i.size_name ? ` (${i.size_name})` : ''}`;

/** Muda a quantidade de um item. Quantidade 0 tira o item (o último item não sai: cancele o pedido). */
export async function setItemQuantity(tx: Tx, storeId: string, a: Actor, id: string, version: number, itemId: string, quantity: number) {
  return edit(tx, storeId, a, id, version, 'itens', async () => {
    const [it] = await tx<{ name: string; size_name: string | null; quantity: number; unit_price_cents: number }[]>`
      SELECT name, size_name, quantity, unit_price_cents FROM order_items WHERE id = ${itemId} AND order_id = ${id} AND store_id = ${storeId}`;
    if (!it) throw new AppError('nao_encontrado', 'Item não encontrado. A tela foi atualizada.');
    if (quantity === it.quantity) throw new AppError('invalido', 'A quantidade não mudou.');
    if (quantity === 0) {
      const [{ n }] = await tx`SELECT count(*)::int AS n FROM order_items WHERE order_id = ${id} AND store_id = ${storeId}`;
      if (n <= 1) throw new AppError('invalido', 'Este é o único item do pedido. Para tirar tudo, cancele o pedido.');
      await tx`DELETE FROM order_items WHERE id = ${itemId} AND store_id = ${storeId}`;
      return { summary: `Removido: ${it.quantity}x ${itemLabel(it)}.`, items: true };
    }
    await tx`UPDATE order_items SET quantity = ${quantity}, line_total_cents = unit_price_cents * ${quantity} WHERE id = ${itemId} AND store_id = ${storeId}`;
    return { summary: `${itemLabel(it)}: ${it.quantity} → ${quantity}.`, items: true };
  });
}

/** Observação de um item (ex.: "sem cebola"). Não mexe no valor. */
export async function setItemNote(tx: Tx, storeId: string, a: Actor, id: string, version: number, itemId: string, notes: string) {
  return edit(tx, storeId, a, id, version, 'itens', async () => {
    const [it] = await tx<{ name: string; size_name: string | null; notes: string }[]>`
      UPDATE order_items i SET notes = ${notes} FROM (SELECT id, notes AS old FROM order_items WHERE id = ${itemId} AND order_id = ${id} AND store_id = ${storeId}) x
      WHERE i.id = x.id RETURNING i.name, i.size_name, x.old AS notes`;
    if (!it) throw new AppError('nao_encontrado', 'Item não encontrado. A tela foi atualizada.');
    if (it.notes === notes) throw new AppError('invalido', 'A observação não mudou.');
    return { summary: notes ? `Observação de ${itemLabel(it)}: "${notes}".` : `Observação de ${itemLabel(it)} apagada.` };
  });
}

/** Acrescenta itens com o preço atual do cardápio (mesma regra do PDV e da vitrine). */
export async function addItems(tx: Tx, storeId: string, a: Actor, id: string, version: number, items: CartSelection[]) {
  return edit(tx, storeId, a, id, version, 'itens', async () => {
    const t = price(await staffMenu(tx, storeId), items);
    const [{ p, n }] = await tx`SELECT coalesce(max(position), 0)::int AS p, count(*)::int AS n FROM order_items WHERE order_id = ${id} AND store_id = ${storeId}`;
    if (n + t.lines.length > 60) throw new AppError('invalido', 'Pedido com itens demais. Faça um pedido separado.');
    await insertLines(tx, a, storeId, id, t.lines, p + 1);
    return { summary: `Adicionado: ${t.lines.map(l => `${l.quantity}x ${l.name}${l.sizeName ? ` (${l.sizeName})` : ''}`).join(', ')} (${formatCents(t.subtotalCents)}).`, items: true };
  });
}

/** Desconto, acréscimo e taxa de entrega. Sempre com motivo. */
export async function setValues(tx: Tx, storeId: string, a: Actor, d: Omit<EditValues, 'id' | 'version'> & { id: string; version: number }) {
  return edit(tx, storeId, a, d.id, d.version, 'valores', async o => {
    const fee = o.fulfillment === 'entrega' && d.deliveryFee !== null ? d.deliveryFee : o.delivery_fee_cents;
    if (d.discount === o.discount_cents && d.surcharge === o.surcharge_cents && fee === o.delivery_fee_cents) throw new AppError('invalido', 'Nenhum valor mudou.');
    // O total vai junto no mesmo UPDATE: o banco confere que total = produtos + entrega − desconto + acréscimo.
    const total = checkTotal(o, o.subtotal_cents + fee - d.discount + d.surcharge, d.discount);
    await tx`UPDATE orders SET discount_cents = ${d.discount}, surcharge_cents = ${d.surcharge}, delivery_fee_cents = ${fee}, total_cents = ${total}
      WHERE id = ${d.id} AND store_id = ${storeId}`;
    const parts: string[] = [];
    if (d.discount !== o.discount_cents) parts.push(`desconto ${formatCents(o.discount_cents)} → ${formatCents(d.discount)}`);
    if (d.surcharge !== o.surcharge_cents) parts.push(`acréscimo ${formatCents(o.surcharge_cents)} → ${formatCents(d.surcharge)}`);
    if (fee !== o.delivery_fee_cents) parts.push(`entrega ${formatCents(o.delivery_fee_cents)} → ${formatCents(fee)}`);
    const s = parts.join(', ');
    return { summary: `${s[0].toUpperCase()}${s.slice(1)}.`, reason: d.reason };
  });
}

/** Forma de pagamento e troco. */
export async function setPayment(tx: Tx, storeId: string, a: Actor, d: Omit<EditPayment, 'id' | 'version'> & { id: string; version: number }) {
  return edit(tx, storeId, a, d.id, d.version, 'pagamento', async o => {
    if (o.pix_paid) throw new AppError('conflito', 'Este pedido já foi pago por Pix. A forma de pagamento não muda.');
    const changeFor = d.payment === 'dinheiro' ? d.changeFor : null;
    if (changeFor !== null && changeFor < o.total_cents) throw new AppError('invalido', `O troco precisa ser para um valor maior que o total (${formatCents(o.total_cents)}).`);
    if (d.payment === o.payment_method && changeFor === o.change_for_cents) throw new AppError('invalido', 'O pagamento não mudou.');
    await tx`UPDATE orders SET payment_method = ${d.payment}, change_for_cents = ${changeFor} WHERE id = ${d.id} AND store_id = ${storeId}`;
    const label = { dinheiro: 'Dinheiro', cartao: 'Cartão', pix: 'Pix' }[d.payment];
    return { summary: `Pagamento: ${label}${changeFor ? `, troco para ${formatCents(changeFor)}` : ''}.` };
  });
}

/** Endereço de entrega. A localização marcada no mapa sai (seria do endereço antigo). */
export async function setAddress(tx: Tx, storeId: string, a: Actor, d: Omit<EditAddress, 'id' | 'version'> & { id: string; version: number }) {
  return edit(tx, storeId, a, d.id, d.version, 'entrega', async o => {
    if (o.fulfillment !== 'entrega') throw new AppError('invalido', 'Este pedido é para retirar na loja: não tem endereço.');
    await tx`UPDATE orders SET street = ${d.street}, street_number = ${d.streetNumber}, complement = ${d.complement}, reference = ${d.reference},
      customer_lat = NULL, customer_lng = NULL WHERE id = ${d.id} AND store_id = ${storeId}`;
    return { summary: 'Endereço de entrega alterado.' };
  });
}

/** Nome, telefone e observação do pedido. Pedido online precisa de telefone. */
export async function setCustomer(tx: Tx, storeId: string, a: Actor, d: Omit<EditCustomer, 'id' | 'version'> & { id: string; version: number }) {
  return edit(tx, storeId, a, d.id, d.version, 'cliente', async o => {
    if (o.channel === 'online' && !d.phone) throw new AppError('invalido', 'Pedido do cardápio online precisa do telefone do cliente.');
    const [old] = await tx`SELECT customer_name, customer_phone, notes, is_test FROM orders WHERE id = ${d.id} AND store_id = ${storeId}`;
    if (old.is_test && d.phone !== old.customer_phone) throw new AppError('invalido', 'No pedido de teste o telefone não muda.');
    const parts: string[] = [];
    if (old.customer_name !== d.name) parts.push('nome');
    if (old.customer_phone !== d.phone) parts.push('telefone');
    if (old.notes !== d.notes) parts.push('observação');
    if (!parts.length) throw new AppError('invalido', 'Nada mudou.');
    await tx`UPDATE orders SET customer_name = ${d.name}, customer_phone = ${d.phone}, notes = ${d.notes} WHERE id = ${d.id} AND store_id = ${storeId}`;
    // O resumo não guarda o dado novo (nome e telefone são dados pessoais): só o que mudou.
    return { summary: `Alterado: ${parts.join(', ')}.` };
  });
}

/** Histórico de alterações do pedido, com quem fez. */
export async function listChanges(tx: Tx, storeId: string, id: string) {
  const rows = await tx`
    SELECT c.version, c.kind, c.summary, c.reason, c.before_total_cents, c.after_total_cents, c.created_at, u.full_name
    FROM order_changes c LEFT JOIN users u ON u.id = c.actor_user_id
    WHERE c.order_id = ${id} AND c.store_id = ${storeId} ORDER BY c.version`;
  return rows.map(r => ({
    version: r.version as number, kind: r.kind as Kind, summary: r.summary as string, reason: r.reason as string,
    beforeCents: r.before_total_cents as number, afterCents: r.after_total_cents as number, at: r.created_at as Date, by: r.full_name as string | null,
  }));
}
