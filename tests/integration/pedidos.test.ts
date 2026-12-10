import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { withPlatform, withTenant } from '@/server/db';
import * as menu from '@/server/menu/service';
import * as ops from '@/server/stores/settings';
import { loadTrackedOrder, placeOrder } from '@/server/orders/checkout';
import { trackingToken, verifyTrackingToken } from '@/server/orders/token';
import { checkoutSchema } from '@/lib/order-validation';
import { fulfillmentSchema } from '@/lib/store-validation';
import { optionGroupSchema, productSchema } from '@/lib/menu-validation';
import { newOwnerWithStore } from '../support/factory';

process.env.APP_ENCRYPTION_KEY ??= 'chave-de-desenvolvimento-com-mais-de-32-caracteres';

async function shop(label: string) {
  const s = await newOwnerWithStore(label);
  const who = { tenantId: s.tenantId, userId: s.userId };
  const actor: menu.Actor = { ...who, canChangePrice: true };
  const ids = await withTenant(s.tenantId, async tx => {
    await ops.saveFulfillment(tx, s.storeId, who, fulfillmentSchema.parse({ delivery: 'on', pickup: 'on', cash: 'on', pix: 'on', pickupEta: '15',
      areas: JSON.stringify([{ name: 'Centro', fee: '5,00', minOrder: '', eta: 40, active: true }]) }));
    const [area] = await tx`SELECT id FROM delivery_areas WHERE store_id = ${s.storeId}`;
    const cat = await menu.saveCategory(tx, s.storeId, actor, { name: 'Lanches', description: '', kind: 'normal', pizzaMaxFlavors: 2 });
    const group = await menu.saveOptionGroup(tx, s.storeId, actor, optionGroupSchema.parse({ name: 'Extras', minChoices: 0, maxChoices: 3, items: [{ name: 'Bacon', price: '4,00', available: 'on' }] }));
    const product = await menu.saveProduct(tx, s.storeId, actor, productSchema.parse({ categoryId: cat, name: 'X-Burguer', description: '', price: '25,90', sizes: [], groupIds: [group], available: 'on' }), null);
    const [item] = await tx`SELECT id FROM option_items WHERE group_id = ${group}`;
    await tx`UPDATE stores SET is_published = true WHERE id = ${s.storeId}`;
    return { areaId: area.id as string, product, group, item: item.id as string };
  });
  return { ...s, who, actor, ...ids };
}

type Shop = Awaited<ReturnType<typeof shop>>;
const order = (s: Shop, extra: Record<string, unknown> = {}) => checkoutSchema.parse({
  idempotencyKey: randomUUID(), expectedTotalCents: 2 * (2590 + 400) + 500,
  items: [{ productId: s.product, options: [{ groupId: s.group, itemId: s.item }], quantity: 2, notes: 'sem cebola' }],
  name: 'Maria Cliente', phone: '11988887777', fulfillment: 'entrega', areaId: s.areaId, street: 'Rua A', streetNumber: '10',
  payment: 'dinheiro', changeFor: '100,00', ...extra,
});
const place = (s: Shop, d: ReturnType<typeof order>, now?: Date) => withPlatform(tx => placeOrder(tx, s.slug, d, { ip: null, now }));

describe('pedido online: gravação', () => {
  it('grava com preço do servidor, cópia de nomes, número sequencial e histórico', async () => {
    const s = await shop('ped-ok');
    const r1 = await place(s, order(s));
    const r2 = await place(s, order(s, { fulfillment: 'retirada', areaId: null, expectedTotalCents: 2 * 2990, payment: 'pix', changeFor: '' }));
    expect([r1.number, r2.number]).toEqual([1, 2]);
    const [o] = await withTenant(s.tenantId, tx => tx`SELECT * FROM orders WHERE id = ${r1.orderId}`);
    expect(o).toMatchObject({ channel: 'online', status: 'novo', subtotal_cents: 5980, delivery_fee_cents: 500, total_cents: 6480, area_name: 'Centro', change_for_cents: 10000, eta_minutes: 40 });
    const items = await withTenant(s.tenantId, tx => tx`SELECT i.name, i.unit_price_cents, i.quantity, i.notes, op.option_name, op.price_cents FROM order_items i JOIN order_item_options op ON op.order_item_id = i.id WHERE i.order_id = ${r1.orderId}`);
    expect(items).toEqual([{ name: 'X-Burguer', unit_price_cents: 2990, quantity: 2, notes: 'sem cebola', option_name: 'Bacon', price_cents: 400 }]);
    // mudar o cardápio depois não altera o pedido
    await withTenant(s.tenantId, tx => tx`UPDATE products SET name = 'Outro nome', price_cents = 1 WHERE id = ${s.product}`);
    const tracked = await withPlatform(tx => loadTrackedOrder(tx, r1.orderId));
    expect(tracked!.items[0]).toMatchObject({ name: 'X-Burguer', lineTotalCents: 5980 });
    expect(tracked!.history.map(h => h.status)).toEqual(['novo']);
    const r2o = await withPlatform(tx => loadTrackedOrder(tx, r2.orderId));
    expect(r2o).toMatchObject({ fulfillment: 'retirada', deliveryFeeCents: 0, totalCents: 5980, etaMinutes: 15, street: null });
  });

  it('total diferente do servidor (preço adulterado ou mudado) não grava nada', async () => {
    const s = await shop('ped-preco');
    await expect(place(s, order(s, { expectedTotalCents: 100 }))).rejects.toThrow(/mudaram/);
    await withTenant(s.tenantId, tx => tx`UPDATE products SET price_cents = 3000 WHERE id = ${s.product}`);
    await expect(place(s, order(s))).rejects.toThrow(/mudaram/);
    const [{ n, seq }] = await withTenant(s.tenantId, tx => tx`SELECT (SELECT count(*)::int FROM orders) AS n, (SELECT order_seq FROM stores WHERE id = ${s.storeId}) AS seq`);
    expect([n, seq]).toEqual([0, 0]);
  });

  it('mesmo envio duas vezes devolve o mesmo pedido; mesma chave com outro conteúdo é recusada', async () => {
    const s = await shop('ped-idem');
    const d = order(s);
    const [a, b] = await Promise.all([place(s, d), place(s, d)]);
    expect(a.orderId).toBe(b.orderId);
    expect([a.created, b.created].sort()).toEqual([false, true]);
    await expect(place(s, { ...d, name: 'Outra Pessoa' })).rejects.toThrow(/já foi usado/);
    const [{ n }] = await withTenant(s.tenantId, tx => tx`SELECT count(*)::int AS n FROM orders`);
    expect(n).toBe(1);
  });

  it('loja fechada, pausada ou não publicada não recebe pedido', async () => {
    const s = await shop('ped-fechada');
    await withTenant(s.tenantId, tx => ops.saveWeeklyHours(tx, s.storeId, s.who, 'America/Sao_Paulo', [{ weekday: 5, opens: '18:00', closes: '23:00' }]));
    await expect(place(s, order(s), new Date('2026-12-11T15:00:00-03:00'))).rejects.toThrow(/fechada agora/);
    expect((await place(s, order(s), new Date('2026-12-11T19:00:00-03:00'))).number).toBe(1);
    await withTenant(s.tenantId, tx => ops.setPause(tx, s.storeId, s.who, { minutes: null }));
    await expect(place(s, order(s), new Date('2026-12-11T19:00:00-03:00'))).rejects.toThrow(/pausou/);
    await withTenant(s.tenantId, tx => tx`UPDATE stores SET is_published = false, orders_paused = false WHERE id = ${s.storeId}`);
    await expect(place(s, order(s), new Date('2026-12-11T19:00:00-03:00'))).rejects.toThrow(/Loja não encontrada/);
  });

  it('recusa pagamento não aceito, troco menor que o total e entrega sem bairro', async () => {
    const s = await shop('ped-regras');
    await expect(place(s, order(s, { payment: 'cartao', changeFor: '' }))).rejects.toThrow(/não é aceita/);
    await expect(place(s, order(s, { changeFor: '10,00' }))).rejects.toThrow(/troco/);
    expect(() => order(s, { areaId: null })).toThrow();
  });

  it('limite de pedidos por telefone contra pedidos falsos', async () => {
    const s = await shop('ped-limite');
    for (let i = 0; i < 5; i++) await place(s, order(s));
    await expect(place(s, order(s))).rejects.toThrow(/Muitas tentativas/);
  });
});

describe('pedido online: isolamento entre lojas', () => {
  it('produto, adicional ou bairro de outra loja não entram no pedido', async () => {
    const a = await shop('ped-iso-a');
    const b = await shop('ped-iso-b');
    await expect(place(b, order(b, { items: [{ productId: a.product, options: [], quantity: 1 }], expectedTotalCents: 3090 }))).rejects.toThrow(/saiu do cardápio/);
    await expect(place(b, order(b, { items: [{ productId: b.product, options: [{ groupId: a.group, itemId: a.item }], quantity: 1 }], expectedTotalCents: 3490 }))).rejects.toThrow(/não está mais disponível/);
    await expect(place(b, order(b, { areaId: a.areaId }))).rejects.toThrow(/bairro/);
  });

  it('loja B não lê os pedidos de A e o banco barra vínculo entre lojas', async () => {
    const a = await shop('ped-iso-a2');
    const b = await shop('ped-iso-b2');
    const r = await place(a, order(a));
    for (const t of ['orders', 'order_items', 'order_item_options', 'order_status_history'] as const) {
      const rows = await withTenant(b.tenantId, tx => tx`SELECT tenant_id FROM ${tx(t)}`);
      expect(rows.every(x => x.tenant_id === b.tenantId), t).toBe(true);
      expect((await withTenant(a.tenantId, tx => tx`SELECT count(*)::int AS n FROM ${tx(t)}`))[0].n, t).toBeGreaterThan(0);
    }
    await expect(withTenant(b.tenantId, tx => tx`UPDATE orders SET status = 'cancelado' WHERE id = ${r.orderId}`)).resolves.toHaveProperty('count', 0);
    await expect(withPlatform(tx => tx`INSERT INTO order_items (tenant_id, store_id, order_id, name, unit_price_cents, quantity, line_total_cents) VALUES (${b.tenantId}, ${b.storeId}, ${r.orderId}, 'x', 1, 1, 1)`)).rejects.toThrow();
    await expect(withTenant(b.tenantId, tx => tx`INSERT INTO order_status_history (tenant_id, store_id, order_id, to_status) VALUES (${a.tenantId}, ${a.storeId}, ${r.orderId}, 'cancelado')`)).rejects.toThrow();
  });

  it('link de acompanhamento só abre com a assinatura certa', async () => {
    const a = await shop('ped-link');
    const r = await place(a, order(a));
    expect(verifyTrackingToken(r.token)).toBe(r.orderId);
    expect(r.token).toBe(trackingToken(r.orderId));
    expect(verifyTrackingToken(`${r.orderId}.${'A'.repeat(32)}`)).toBeNull();
    expect(verifyTrackingToken(r.orderId)).toBeNull();
    const other = randomUUID();
    expect(verifyTrackingToken(`${other}.${r.token.split('.')[1]}`)).toBeNull();
  });
});
