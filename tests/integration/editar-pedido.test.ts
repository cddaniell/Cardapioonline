import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { withPlatform, withTenant } from '@/server/db';
import * as menu from '@/server/menu/service';
import * as ops from '@/server/stores/settings';
import * as admin from '@/server/orders/admin';
import * as edit from '@/server/orders/edit';
import * as stock from '@/server/stock/service';
import * as pos from '@/server/pos/service';
import { loadTrackedOrder, placeOrder } from '@/server/orders/checkout';
import { loadTenantAccess, requirePermission } from '@/server/authz/access';
import { checkoutSchema } from '@/lib/order-validation';
import { fulfillmentSchema } from '@/lib/store-validation';
import { productSchema } from '@/lib/menu-validation';
import { editValuesSchema } from '@/lib/order-edit-validation';
import { addMember, newOwnerWithStore } from '../support/factory';

process.env.APP_ENCRYPTION_KEY ??= 'chave-de-desenvolvimento-com-mais-de-32-caracteres';

async function shop(label: string) {
  const s = await newOwnerWithStore(label);
  const who = { tenantId: s.tenantId, userId: s.userId };
  const ids = await withTenant(s.tenantId, async tx => {
    await ops.saveFulfillment(tx, s.storeId, who, fulfillmentSchema.parse({ delivery: 'on', pickup: 'on', cash: 'on', pix: 'on', pickupEta: '15',
      areas: JSON.stringify([{ name: 'Centro', fee: '5,00', minOrder: '', eta: 40, active: true }]) }));
    const [area] = await tx`SELECT id FROM delivery_areas WHERE store_id = ${s.storeId}`;
    const cat = await menu.saveCategory(tx, s.storeId, { ...who, canChangePrice: true }, { name: 'Lanches', description: '', kind: 'normal', pizzaMaxFlavors: 2 });
    const mk = (name: string, price: string) => menu.saveProduct(tx, s.storeId, { ...who, canChangePrice: true }, productSchema.parse({ categoryId: cat, name, description: '', price, sizes: [], groupIds: [], available: 'on' }), null);
    const burger = await mk('X-Burguer', '20,00');
    const soda = await mk('Refrigerante', '6,00');
    await tx`UPDATE stores SET is_published = true WHERE id = ${s.storeId}`;
    return { areaId: area.id as string, burger, soda };
  });
  return { ...s, who, ...ids };
}
type Shop = Awaited<ReturnType<typeof shop>>;

/** Pedido online de entrega: 2x X-Burguer (40,00) + entrega 5,00 = 45,00, em dinheiro com troco para 50,00. */
const place = (s: Shop, opts: { payment?: 'dinheiro' | 'pix'; changeFor?: string } = {}) => withPlatform(tx => placeOrder(tx, s.slug, checkoutSchema.parse({
  idempotencyKey: randomUUID(), expectedTotalCents: 4500,
  items: [{ productId: s.burger, options: [], quantity: 2, notes: '' }],
  name: 'Maria Cliente', phone: '11988887777', fulfillment: 'entrega', areaId: s.areaId,
  street: 'Rua A', streetNumber: '10', payment: opts.payment ?? 'dinheiro', changeFor: opts.changeFor ?? '50,00',
}), { ip: null }));

const load = (s: Shop, id: string) => withTenant(s.tenantId, tx => admin.loadStoreOrder(tx, s.storeId, id));
const inTx = <T>(s: Shop, fn: (tx: Parameters<Parameters<typeof withTenant>[1]>[0]) => Promise<T>) => withTenant(s.tenantId, fn);
const values = (id: string, version: number, v: { discount?: string; surcharge?: string; deliveryFee?: string; reason?: string }) =>
  editValuesSchema.parse({ id, version, reason: 'cliente fiel', ...v });

describe('edição de pedidos', () => {
  it('muda quantidade, acrescenta e tira itens: recalcula total, sobe a versão, guarda histórico e o cliente vê', async () => {
    const s = await shop('edit-itens');
    const { orderId } = await place(s);
    let o = (await load(s, orderId))!;
    expect(o).toMatchObject({ version: 1, totalCents: 4500, subtotalCents: 4000 });
    const burgerItem = o.items[0].id;

    // 2 → 3 lanches: 60,00 + 5,00. O troco para 50,00 deixou de servir e é apagado com aviso.
    const r1 = await inTx(s, tx => edit.setItemQuantity(tx, s.storeId, s.who, orderId, 1, burgerItem, 3));
    expect(r1).toMatchObject({ version: 2, totalCents: 6500 });
    expect(r1.summary).toMatch(/X-Burguer: 2 → 3\. Troco apagado/);
    o = (await load(s, orderId))!;
    expect(o).toMatchObject({ version: 2, subtotalCents: 6000, totalCents: 6500, changeForCents: null });

    // Acrescenta 2 refrigerantes com o preço do cardápio (o navegador não manda preço).
    const r2 = await inTx(s, tx => edit.addItems(tx, s.storeId, s.who, orderId, 2, [{ productId: s.soda, options: [], quantity: 2, notes: '' }]));
    expect(r2).toMatchObject({ version: 3, totalCents: 7700 });

    // Tira os lanches: sobra o refrigerante.
    await inTx(s, tx => edit.setItemQuantity(tx, s.storeId, s.who, orderId, 3, burgerItem, 0));
    o = (await load(s, orderId))!;
    expect(o.items.map(i => [i.name, i.quantity, i.lineTotalCents])).toEqual([['Refrigerante', 2, 1200]]);
    expect(o).toMatchObject({ version: 4, subtotalCents: 1200, totalCents: 1700 });

    // O último item não sai: para tirar tudo, cancela.
    await expect(inTx(s, tx => edit.setItemQuantity(tx, s.storeId, s.who, orderId, 4, o.items[0].id, 0))).rejects.toThrow('único item');
    // Observação do item
    await inTx(s, tx => edit.setItemNote(tx, s.storeId, s.who, orderId, 4, o.items[0].id, 'bem gelado'));

    const changes = await inTx(s, tx => edit.listChanges(tx, s.storeId, orderId));
    expect(changes.map(c => [c.version, c.kind, c.beforeCents, c.afterCents, c.by])).toEqual([
      [2, 'itens', 4500, 6500, 'Dono edit-itens'], [3, 'itens', 6500, 7700, 'Dono edit-itens'],
      [4, 'itens', 7700, 1700, 'Dono edit-itens'], [5, 'itens', 1700, 1700, 'Dono edit-itens'],
    ]);
    const tracked = (await withPlatform(tx => loadTrackedOrder(tx, orderId)))!;
    expect(tracked).toMatchObject({ totalCents: 1700 });
    expect(tracked.editedAt).toBeInstanceOf(Date);
    expect(tracked.items[0].notes).toBe('bem gelado');

    // Auditoria: só números, nada do cliente.
    const logs = await withPlatform(tx => tx`SELECT metadata FROM audit_logs WHERE tenant_id = ${s.tenantId} AND action = 'pedido.editado' ORDER BY id`);
    expect(logs).toHaveLength(4);
    expect(logs[0].metadata).toMatchObject({ tipo: 'itens', versao: 2, antes: 4500, depois: 6500 });
    expect(JSON.stringify(logs.map(l => l.metadata))).not.toMatch(/Maria|11988887777|Rua A/);
  });

  it('recusa salvar por cima quando outra pessoa alterou antes (versão vista ficou velha)', async () => {
    const s = await shop('edit-versao');
    const { orderId } = await place(s);
    const item = (await load(s, orderId))!.items[0].id;
    await inTx(s, tx => edit.setItemQuantity(tx, s.storeId, s.who, orderId, 1, item, 3));
    await expect(inTx(s, tx => edit.setItemQuantity(tx, s.storeId, s.who, orderId, 1, item, 1))).rejects.toThrow('Outra pessoa alterou');
    await expect(inTx(s, tx => edit.setValues(tx, s.storeId, s.who, values(orderId, 1, { discount: '1,00' })))).rejects.toThrow('Outra pessoa alterou');
    expect((await load(s, orderId))!).toMatchObject({ version: 2, totalCents: 6500 });
  });

  it('desconto, acréscimo e taxa de entrega com motivo; desconto não passa do total', async () => {
    const s = await shop('edit-valores');
    const { orderId } = await place(s, { changeFor: '' });
    const r = await inTx(s, tx => edit.setValues(tx, s.storeId, s.who, values(orderId, 1, { discount: '10,00', surcharge: '2,00', deliveryFee: '0' })));
    // 40 + 0 − 10 + 2
    expect(r.totalCents).toBe(3200);
    const o = (await load(s, orderId))!;
    expect(o).toMatchObject({ discountCents: 1000, surchargeCents: 200, deliveryFeeCents: 0, totalCents: 3200 });
    const [c] = await inTx(s, tx => edit.listChanges(tx, s.storeId, orderId));
    expect(c).toMatchObject({ kind: 'valores', reason: 'cliente fiel' });
    expect(c.summary).toMatch(/Desconto R\$\s0,00 → R\$\s10,00/);
    await expect(inTx(s, tx => edit.setValues(tx, s.storeId, s.who, values(orderId, 2, { discount: '50,00', surcharge: '2,00' })))).rejects.toThrow('desconto passou');
    expect(() => values(orderId, 2, { discount: '1,00', reason: '' })).toThrow();
    // O banco também segura: total sempre bate com a conta e nunca fica negativo.
    await expect(withPlatform(tx => tx`UPDATE orders SET discount_cents = 999999 WHERE id = ${orderId}`)).rejects.toThrow(/orders_total_confere/);
  });

  it('pagamento, endereço e cliente; telefone continua obrigatório no pedido online', async () => {
    const s = await shop('edit-dados');
    const { orderId } = await place(s);
    await inTx(s, tx => edit.setPayment(tx, s.storeId, s.who, { id: orderId, version: 1, payment: 'cartao', changeFor: null }));
    await expect(inTx(s, tx => edit.setPayment(tx, s.storeId, s.who, { id: orderId, version: 2, payment: 'dinheiro', changeFor: 1000 }))).rejects.toThrow('maior que o total');
    await withPlatform(tx => tx`UPDATE orders SET customer_lat = -23.5, customer_lng = -46.6 WHERE id = ${orderId}`);
    await inTx(s, tx => edit.setAddress(tx, s.storeId, s.who, { id: orderId, version: 2, street: 'Rua Nova', streetNumber: '99', complement: 'fundos', reference: null }));
    await expect(inTx(s, tx => edit.setCustomer(tx, s.storeId, s.who, { id: orderId, version: 3, name: 'Maria Souza', phone: null, notes: '' }))).rejects.toThrow('precisa do telefone');
    await inTx(s, tx => edit.setCustomer(tx, s.storeId, s.who, { id: orderId, version: 3, name: 'Maria Souza', phone: '11977776666', notes: 'interfone quebrado' }));
    const o = (await load(s, orderId))!;
    expect(o).toMatchObject({ paymentMethod: 'cartao', changeForCents: null, street: 'Rua Nova', streetNumber: '99', complement: 'fundos', location: null,
      customerName: 'Maria Souza', customerPhone: '11977776666', notes: 'interfone quebrado', version: 4, totalCents: 4500 });
    // O histórico não guarda nome, telefone nem endereço novos (dados pessoais).
    const changes = await inTx(s, tx => edit.listChanges(tx, s.storeId, orderId));
    expect(changes.map(c => c.kind)).toEqual(['pagamento', 'entrega', 'cliente']);
    expect(JSON.stringify(changes)).not.toMatch(/Souza|11977776666|Rua Nova/);
  });

  it('Pix online já pago: valor e forma de pagamento travados, endereço pode mudar', async () => {
    const s = await shop('edit-pix');
    const { orderId } = await place(s, { changeFor: '' });
    await withPlatform(tx => tx`INSERT INTO order_payments (tenant_id, store_id, order_id, status, amount_cents, expires_at, paid_at)
      VALUES (${s.tenantId}, ${s.storeId}, ${orderId}, 'pago', 4500, now() + interval '30 minutes', now())`);
    const item = (await load(s, orderId))!.items[0].id;
    await expect(inTx(s, tx => edit.setItemQuantity(tx, s.storeId, s.who, orderId, 1, item, 3))).rejects.toThrow('já foi pago por Pix');
    await expect(inTx(s, tx => edit.setValues(tx, s.storeId, s.who, values(orderId, 1, { discount: '5,00' })))).rejects.toThrow('já foi pago por Pix');
    await expect(inTx(s, tx => edit.setPayment(tx, s.storeId, s.who, { id: orderId, version: 1, payment: 'cartao', changeFor: null }))).rejects.toThrow('já foi pago por Pix');
    // Trocar só a observação do item não mexe no valor: pode.
    await inTx(s, tx => edit.setItemNote(tx, s.storeId, s.who, orderId, 1, item, 'sem cebola'));
    await inTx(s, tx => edit.setAddress(tx, s.storeId, s.who, { id: orderId, version: 2, street: 'Rua B', streetNumber: '1', complement: null, reference: null }));
    expect((await load(s, orderId))!).toMatchObject({ totalCents: 4500, version: 3 });
  });

  it('não edita pedido concluído, cancelado, nem comanda aberta', async () => {
    const s = await shop('edit-bloqueio');
    const a = await place(s);
    await inTx(s, tx => admin.cancelOrder(tx, s.storeId, s.who, a.orderId, 'novo', 'cliente desistiu'));
    await expect(inTx(s, tx => edit.setValues(tx, s.storeId, s.who, values(a.orderId, 1, { discount: '1,00' })))).rejects.toThrow('cancelado não pode');
    const b = await place(s);
    for (const [from, to] of [['novo', 'confirmado'], ['confirmado', 'em_preparo'], ['em_preparo', 'saiu_entrega'], ['saiu_entrega', 'concluido']] as const)
      await inTx(s, tx => admin.changeStatus(tx, s.storeId, s.who, b.orderId, from, to));
    await expect(inTx(s, tx => edit.setValues(tx, s.storeId, s.who, values(b.orderId, 1, { discount: '1,00' })))).rejects.toThrow('concluído não pode');

    await inTx(s, tx => pos.setTablesEnabled(tx, s.storeId, s.who, true));
    await inTx(s, tx => pos.saveTables(tx, s.storeId, s.who, [{ name: '1' }]));
    const [t] = await inTx(s, tx => tx`SELECT id FROM store_tables WHERE store_id = ${s.storeId}`);
    const tab = await inTx(s, tx => pos.openTab(tx, s.storeId, s.who, t.id, ''));
    await expect(inTx(s, tx => edit.addItems(tx, s.storeId, s.who, tab.orderId, 1, [{ productId: s.soda, options: [], quantity: 1, notes: '' }]))).rejects.toThrow('Comanda aberta');
  });

  it('estoque acompanha a edição: a mais baixa, a menos devolve', async () => {
    const s = await shop('edit-estoque');
    await inTx(s, tx => stock.setTracking(tx, s.who, s.storeId, s.soda, { tracked: true, qty: 10, min: 0 }));
    const { orderId } = await place(s, { changeFor: '' });
    await inTx(s, tx => edit.addItems(tx, s.storeId, s.who, orderId, 1, [{ productId: s.soda, options: [], quantity: 3, notes: '' }]));
    const qty = async () => (await withPlatform(tx => tx`SELECT stock_qty FROM products WHERE id = ${s.soda}`))[0].stock_qty;
    expect(await qty()).toBe(7);
    const soda = (await load(s, orderId))!.items.find(i => i.name === 'Refrigerante')!;
    await inTx(s, tx => edit.setItemQuantity(tx, s.storeId, s.who, orderId, 2, soda.id, 1));
    expect(await qty()).toBe(9);
    await inTx(s, tx => edit.setItemQuantity(tx, s.storeId, s.who, orderId, 3, soda.id, 0));
    expect(await qty()).toBe(10);
  });

  it('isolamento: outra loja não edita nem vê as alterações; papéis certos para cada parte', async () => {
    const s = await shop('edit-a');
    const other = await shop('edit-b');
    const { orderId } = await place(s);
    await inTx(s, tx => edit.setValues(tx, s.storeId, s.who, values(orderId, 1, { discount: '1,00' })));
    // Mesmo sabendo o id, o tenant B não acha o pedido (RLS + store_id).
    await expect(withTenant(other.tenantId, tx => edit.setValues(tx, other.storeId, other.who, values(orderId, 2, { discount: '5,00' })))).rejects.toThrow('não encontrado');
    await expect(withTenant(other.tenantId, tx => edit.setValues(tx, s.storeId, other.who, values(orderId, 2, { discount: '5,00' })))).rejects.toThrow('não encontrado');
    expect(await withTenant(other.tenantId, tx => tx`SELECT * FROM order_changes WHERE order_id = ${orderId}`)).toHaveLength(0);
    expect(await withTenant(s.tenantId, tx => tx`SELECT * FROM order_changes WHERE order_id = ${orderId}`)).toHaveLength(1);
    // Inserir alteração em nome de outro tenant é barrado pelo banco.
    await expect(withTenant(other.tenantId, tx => tx`INSERT INTO order_changes (tenant_id, store_id, order_id, version, kind, summary, before_total_cents, after_total_cents)
      VALUES (${s.tenantId}, ${s.storeId}, ${orderId}, 9, 'valores', 'x', 0, 0)`)).rejects.toThrow(/row-level security/);

    const access = async (role: string) => withPlatform(async tx => loadTenantAccess(tx, await addMember(s.tenantId, role, `${role}-ed`), s.tenantId));
    const garcom = await access('garcom');
    requirePermission(garcom, 'pedidos.criar');
    expect(() => requirePermission(garcom, 'descontos.aplicar')).toThrow();
    const atendente = await access('atendente');
    requirePermission(atendente, 'pedidos.atualizar_status');
    expect(() => requirePermission(atendente, 'descontos.aplicar')).toThrow();
    const caixa = await access('caixa');
    requirePermission(caixa, 'descontos.aplicar');
    const cozinha = await access('cozinha');
    expect(() => requirePermission(cozinha, 'pedidos.criar')).toThrow();
  });
});
