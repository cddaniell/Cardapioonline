import { randomUUID } from 'node:crypto';
import type { Tx } from '../db';
import { AppError } from '../errors';
import { audit } from '../audit';
import { rateLimit } from '../ratelimit';
import type { Actor } from './admin';

/**
 * Pedido de teste: a loja vê o painel tocar, imprime e avança o pedido sem precisar de um cliente.
 *
 * Regras:
 * - Feito pelo painel (sessão da loja), nunca pela vitrine.
 * - Cliente fixo "Cliente de teste" com telefone 00000000000 (o banco só aceita esse telefone com `is_test`).
 * - Usa o primeiro produto disponível que não exige escolha de adicional (tamanho mais barato, se tiver).
 * - Não conta no limite do plano, não entra nas vendas do dia, nos mais vendidos nem nas métricas.
 * - No máximo 5 por hora por loja.
 */
export const TEST_PHONE = '00000000000';
export const TEST_CUSTOMER = 'Cliente de teste';

export async function createTestOrder(tx: Tx, storeId: string, a: Actor) {
  await rateLimit(tx, `pedido-teste:${storeId}`, 5, 3600);
  const [store] = await tx<{ id: string; pickup_eta_minutes: number }[]>`
    SELECT id, pickup_eta_minutes FROM stores WHERE id = ${storeId} AND deleted_at IS NULL FOR UPDATE`;
  if (!store) throw new AppError('nao_encontrado', 'Loja não encontrada.');

  const [p] = await tx<{ id: string; name: string; price_cents: number; size_name: string | null; size_price: number | null }[]>`
    SELECT p.id, p.name, p.price_cents, sz.name AS size_name, sz.price_cents AS size_price
    FROM products p
    JOIN menu_categories c ON c.id = p.category_id AND c.store_id = p.store_id AND c.archived_at IS NULL AND c.is_visible
    LEFT JOIN LATERAL (SELECT name, price_cents FROM product_sizes WHERE product_id = p.id AND store_id = p.store_id ORDER BY price_cents, position LIMIT 1) sz ON true
    WHERE p.store_id = ${storeId} AND p.is_available AND p.archived_at IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM product_option_groups pg JOIN option_groups g ON g.id = pg.group_id AND g.store_id = pg.store_id
        WHERE pg.product_id = p.id AND pg.store_id = p.store_id AND g.archived_at IS NULL AND g.min_choices > 0)
    ORDER BY c.position, p.position, p.created_at LIMIT 1`;
  if (!p) throw new AppError('invalido', 'Cadastre pelo menos um produto disponível (sem adicional obrigatório) para fazer o pedido de teste.');

  const unit = p.size_price ?? p.price_cents;
  const [{ order_seq: number }] = await tx`UPDATE stores SET order_seq = order_seq + 1 WHERE id = ${storeId} RETURNING order_seq`;
  const [o] = await tx`
    INSERT INTO orders (tenant_id, store_id, number, channel, fulfillment, customer_name, customer_phone, payment_method, notes,
      subtotal_cents, delivery_fee_cents, total_cents, eta_minutes, idempotency_key, request_hash, is_test)
    VALUES (${a.tenantId}, ${storeId}, ${number}, 'online', 'retirada', ${TEST_CUSTOMER}, ${TEST_PHONE}, 'pix', 'Pedido de teste: pode avançar e concluir à vontade.',
      ${unit}, 0, ${unit}, ${store.pickup_eta_minutes}, ${randomUUID()}, 'teste', true)
    RETURNING id`;
  await tx`
    INSERT INTO order_items (tenant_id, store_id, order_id, product_id, name, size_name, unit_price_cents, quantity, line_total_cents, notes, position)
    VALUES (${a.tenantId}, ${storeId}, ${o.id}, ${p.id}, ${p.name}, ${p.size_name}, ${unit}, 1, ${unit}, '', 1)`;
  await tx`INSERT INTO order_status_history (tenant_id, store_id, order_id, from_status, to_status, actor_user_id)
    VALUES (${a.tenantId}, ${storeId}, ${o.id}, NULL, 'novo', ${a.userId})`;
  await audit(tx, { tenantId: a.tenantId, actorUserId: a.userId, action: 'pedido.teste_criado', targetType: 'order', targetId: o.id, metadata: { numero: number }, ip: a.ip });
  return { orderId: o.id as string, number: number as number };
}
