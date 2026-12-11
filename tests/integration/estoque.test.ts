import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { withPlatform, withTenant } from '@/server/db';
import * as menu from '@/server/menu/service';
import * as admin from '@/server/orders/admin';
import * as pos from '@/server/pos/service';
import * as stock from '@/server/stock/service';
import { placeOrder } from '@/server/orders/checkout';
import { loadStorefront } from '@/server/storefront/service';
import { checkoutSchema } from '@/lib/order-validation';
import { counterSaleSchema } from '@/lib/pos-validation';
import { moveSchema, trackingSchema } from '@/lib/stock-validation';
import { newOwnerWithStore } from '../support/factory';

process.env.APP_ENCRYPTION_KEY ??= 'chave-de-desenvolvimento-com-mais-de-32-caracteres';

/** Loja do cadastro real (X-Burguer 25,00, refrigerante 6,00, Combo X-Burguer 29,90), publicada. */
async function shop(label: string) {
  const s = await newOwnerWithStore(label, { starterMenu: true });
  await withPlatform(tx => tx`UPDATE stores SET is_published = true WHERE id = ${s.storeId}`);
  const ids = await withTenant(s.tenantId, async tx => {
    const rows = await tx`SELECT id, name FROM products WHERE store_id = ${s.storeId}`;
    const by = (n: string) => rows.find(r => r.name === n)!.id as string;
    return { burger: by('X-Burguer'), soda: by('Refrigerante lata 350 ml'), combo: by('Combo X-Burguer') };
  });
  return { ...s, who: { tenantId: s.tenantId, userId: s.userId, ip: null, canChangePrice: true }, ...ids };
}
type Shop = Awaited<ReturnType<typeof shop>>;

const track = (s: Shop, productId: string, qty: number, min = 2) =>
  withTenant(s.tenantId, tx => stock.setTracking(tx, s.who, s.storeId, productId, trackingSchema.parse({ productId, tracked: 'on', qty: String(qty), min: String(min) })));
const product = (s: Shop, id: string) => withPlatform(async tx => (await tx`SELECT stock_qty, is_available, sold_out_by_stock FROM products WHERE id = ${id}`)[0]);
const online = (s: Shop, items: { productId: string; options?: { groupId: string; itemId: string }[]; quantity: number }[], expected: number) =>
  withPlatform(tx => placeOrder(tx, s.slug, checkoutSchema.parse({
    idempotencyKey: randomUUID(), expectedTotalCents: expected, items: items.map(i => ({ options: [], ...i })),
    name: 'Ana Cliente', phone: '11977776666', fulfillment: 'retirada', areaId: null,
    street: '', streetNumber: '', complement: '', reference: '', payment: 'dinheiro', changeFor: '', notes: '',
  }), { ip: null }));
const counter = (s: Shop, qty: number) => withTenant(s.tenantId, tx => pos.createCounterSale(tx, s.storeId, s.who, counterSaleSchema.parse({
  idempotencyKey: randomUUID(), expectedTotalCents: 600 * qty, items: [{ productId: s.soda, options: [], quantity: qty }],
  customerName: '', phone: '', payment: 'dinheiro', changeFor: '', notes: '', sendToKitchen: false,
})));

describe('estoque', () => {
  it('valida os formulários', () => {
    expect(trackingSchema.parse({ productId: randomUUID(), tracked: 'on', qty: '12', min: '3' })).toMatchObject({ tracked: true, qty: 12, min: 3 });
    expect(() => trackingSchema.parse({ productId: randomUUID(), tracked: 'on', qty: '', min: '3' })).toThrow(/quantas unidades/);
    expect(() => moveSchema.parse({ productId: randomUUID(), kind: 'entrada', qty: '0' })).toThrow(/maior que zero/);
    expect(moveSchema.parse({ productId: randomUUID(), kind: 'ajuste', qty: '0' }).qty).toBe(0);
    expect(() => moveSchema.parse({ productId: randomUUID(), kind: 'perda', qty: '1,5' })).toThrow(/inteiro/);
  });

  it('venda online baixa, recusa quando falta e o cancelamento devolve', async () => {
    const s = await shop('est-online');
    await track(s, s.soda, 3);
    const r = await online(s, [{ productId: s.soda, quantity: 2 }], 1200);
    expect(await product(s, s.soda)).toMatchObject({ stock_qty: 1, is_available: true });
    await expect(online(s, [{ productId: s.soda, quantity: 2 }], 1200)).rejects.toThrow(/Só restam 1 de Refrigerante/);
    expect(await product(s, s.soda)).toMatchObject({ stock_qty: 1 });
    const [o] = await withPlatform(tx => tx`SELECT status FROM orders WHERE id = ${r.orderId}`);
    await withTenant(s.tenantId, tx => admin.cancelOrder(tx, s.storeId, { ...s.who, ip: null }, r.orderId, o.status, 'Cliente desistiu'));
    expect(await product(s, s.soda)).toMatchObject({ stock_qty: 3 });
    const moves = await withPlatform(tx => tx`SELECT kind, quantity, balance_after FROM stock_movements WHERE product_id = ${s.soda} ORDER BY created_at, id`);
    expect(moves.map(m => [m.kind, m.quantity, m.balance_after])).toEqual([['ajuste', 3, 3], ['venda', -2, 1], ['estorno', 2, 3]]);
  });

  it('zerou esgota no cardápio; entrada libera de novo; esgotado à mão continua esgotado', async () => {
    const s = await shop('est-zero');
    await track(s, s.soda, 2);
    await counter(s, 2);
    expect(await product(s, s.soda)).toMatchObject({ stock_qty: 0, is_available: false, sold_out_by_stock: true });
    const sf = await withPlatform(tx => loadStorefront(tx, s.slug));
    expect(sf!.categories.flatMap(c => c.products).find(p => p.id === s.soda)!.available).toBe(false);
    // o combo perde a única bebida: fica esgotado também
    expect(sf!.categories.flatMap(c => c.products).find(p => p.id === s.combo)!.available).toBe(false);
    await expect(withTenant(s.tenantId, tx => menu.setProductFlag(tx, s.storeId, s.who, s.soda, 'available', true))).rejects.toThrow(/estoque deste produto está zerado/);
    expect(await withTenant(s.tenantId, tx => stock.manualMove(tx, s.who, s.storeId, s.soda, 'entrada', 24, 'atacado'))).toBe(24);
    expect(await product(s, s.soda)).toMatchObject({ stock_qty: 24, is_available: true, sold_out_by_stock: false });
    // a loja esgota à mão: entrada nova não religa sozinha
    await withTenant(s.tenantId, tx => menu.setProductFlag(tx, s.storeId, s.who, s.soda, 'available', false));
    await withTenant(s.tenantId, tx => stock.manualMove(tx, s.who, s.storeId, s.soda, 'entrada', 1, ''));
    expect(await product(s, s.soda)).toMatchObject({ stock_qty: 25, is_available: false });
  });

  it('balcão vende mesmo sem estoque suficiente, sem ficar negativo', async () => {
    const s = await shop('est-balcao');
    await track(s, s.soda, 1);
    await counter(s, 3);
    expect(await product(s, s.soda)).toMatchObject({ stock_qty: 0 });
  });

  it('combo baixa o produto escolhido na etapa', async () => {
    const s = await shop('est-combo');
    await track(s, s.soda, 5);
    await track(s, s.burger, 5);
    const sf = await withPlatform(tx => loadStorefront(tx, s.slug));
    const combo = sf!.categories.flatMap(c => c.products).find(p => p.id === s.combo)!;
    const options = combo.groups.map(g => ({ groupId: g.id, itemId: g.items[0].id }));
    await online(s, [{ productId: s.combo, options, quantity: 2 }], 5980);
    expect(await product(s, s.soda)).toMatchObject({ stock_qty: 3 });
    expect(await product(s, s.burger)).toMatchObject({ stock_qty: 3 });
    const opts = await withPlatform(tx => tx`SELECT option_name, product_id FROM order_item_options WHERE store_id = ${s.storeId} ORDER BY position`);
    expect(opts.map(o => o.product_id).sort()).toEqual([s.burger, s.soda].sort());
  });

  it('comanda: lançar baixa, retirar item e cancelar devolvem', async () => {
    const s = await shop('est-mesa');
    await track(s, s.soda, 10);
    await withTenant(s.tenantId, tx => pos.setTablesEnabled(tx, s.storeId, s.who, true));
    const [t] = await withTenant(s.tenantId, tx => pos.listTables(tx, s.storeId));
    const tab = await withTenant(s.tenantId, tx => pos.openTab(tx, s.storeId, s.who, t.id, ''));
    const orderId = (tab as { orderId: string }).orderId;
    await withTenant(s.tenantId, tx => pos.addToTab(tx, s.storeId, s.who, orderId, [{ productId: s.soda, options: [], quantity: 4 }]));
    expect(await product(s, s.soda)).toMatchObject({ stock_qty: 6 });
    const [it] = await withPlatform(tx => tx`SELECT id FROM order_items WHERE order_id = ${orderId}`);
    await withTenant(s.tenantId, tx => pos.addToTab(tx, s.storeId, s.who, orderId, [{ productId: s.soda, options: [], quantity: 1 }]));
    await withTenant(s.tenantId, tx => pos.removeTabItem(tx, s.storeId, s.who, orderId, it.id));
    expect(await product(s, s.soda)).toMatchObject({ stock_qty: 9 });
    await withTenant(s.tenantId, tx => pos.cancelTab(tx, s.storeId, s.who, orderId, 'Mesa foi embora'));
    expect(await product(s, s.soda)).toMatchObject({ stock_qty: 10 });
  });

  it('perda, contagem, combo sem estoque e desligar o controle', async () => {
    const s = await shop('est-manual');
    await expect(withTenant(s.tenantId, tx => stock.manualMove(tx, s.who, s.storeId, s.soda, 'entrada', 5, ''))).rejects.toThrow(/Ligue o controle/);
    await track(s, s.soda, 5);
    await expect(withTenant(s.tenantId, tx => stock.manualMove(tx, s.who, s.storeId, s.soda, 'perda', 9, ''))).rejects.toThrow(/Só há 5/);
    expect(await withTenant(s.tenantId, tx => stock.manualMove(tx, s.who, s.storeId, s.soda, 'perda', 2, 'venceu'))).toBe(3);
    expect(await withTenant(s.tenantId, tx => stock.manualMove(tx, s.who, s.storeId, s.soda, 'ajuste', 0, 'contagem'))).toBe(0);
    expect(await product(s, s.soda)).toMatchObject({ is_available: false, sold_out_by_stock: true });
    expect((await withTenant(s.tenantId, tx => stock.lowStock(tx, s.storeId))).map(p => p.name)).toEqual(['Refrigerante lata 350 ml']);
    await expect(track(s, s.combo, 3)).rejects.toThrow(/Combo não tem estoque próprio/);
    await withTenant(s.tenantId, tx => stock.setTracking(tx, s.who, s.storeId, s.soda, { tracked: false, qty: null, min: 0 }));
    expect(await product(s, s.soda)).toMatchObject({ is_available: true, sold_out_by_stock: false });
    const logs = await withPlatform(tx => tx`SELECT action FROM audit_logs WHERE tenant_id = ${s.tenantId} AND action LIKE 'estoque.%'`);
    expect(logs.map(l => l.action)).toEqual(expect.arrayContaining(['estoque.controle', 'estoque.perda', 'estoque.ajuste']));
  });

  it('uma loja não vê nem mexe no estoque da outra', async () => {
    const a = await shop('est-a');
    const b = await shop('est-b');
    await track(a, a.soda, 5);
    expect(await withTenant(b.tenantId, tx => tx`SELECT id FROM stock_movements`)).toEqual([]);
    expect(await withTenant(b.tenantId, tx => stock.listStock(tx, a.storeId))).toEqual([]);
    await expect(withTenant(b.tenantId, tx => stock.manualMove(tx, b.who, a.storeId, a.soda, 'entrada', 5, ''))).rejects.toThrow(/não encontrado/);
    await expect(withTenant(b.tenantId, tx => tx`INSERT INTO stock_movements (tenant_id, store_id, product_id, kind, quantity, balance_after)
      VALUES (${a.tenantId}, ${a.storeId}, ${a.soda}, 'entrada', 1, 6)`)).rejects.toThrow();
    expect(await product(a, a.soda)).toMatchObject({ stock_qty: 5 });
  });
});
