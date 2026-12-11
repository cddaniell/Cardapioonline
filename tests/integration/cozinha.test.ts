import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { withPlatform, withTenant } from '@/server/db';
import * as menu from '@/server/menu/service';
import * as ops from '@/server/stores/settings';
import * as admin from '@/server/orders/admin';
import * as edit from '@/server/orders/edit';
import { kitchenBoard } from '@/server/kitchen/service';
import { placeOrder } from '@/server/orders/checkout';
import { loadTenantAccess, can } from '@/server/authz/access';
import { checkoutSchema } from '@/lib/order-validation';
import { fulfillmentSchema } from '@/lib/store-validation';
import { productSchema } from '@/lib/menu-validation';
import { addMember, newOwnerWithStore } from '../support/factory';

process.env.APP_ENCRYPTION_KEY ??= 'chave-de-desenvolvimento-com-mais-de-32-caracteres';

async function shop(label: string) {
  const s = await newOwnerWithStore(label);
  const who = { tenantId: s.tenantId, userId: s.userId };
  const ids = await withTenant(s.tenantId, async tx => {
    await ops.saveFulfillment(tx, s.storeId, who, fulfillmentSchema.parse({ delivery: 'on', pickup: 'on', cash: 'on', pix: 'on', pickupEta: '15',
      areas: JSON.stringify([{ name: 'Centro', fee: '5,00', minOrder: '', eta: 40, active: true }]) }));
    const [area] = await tx`SELECT id FROM delivery_areas WHERE store_id = ${s.storeId}`;
    const lanches = await menu.saveCategory(tx, s.storeId, { ...who, canChangePrice: true }, { name: 'Lanches', description: '', kind: 'normal', pizzaMaxFlavors: 2 });
    const bebidas = await menu.saveCategory(tx, s.storeId, { ...who, canChangePrice: true }, { name: 'Bebidas', description: '', kind: 'normal', pizzaMaxFlavors: 2 });
    const mk = (cat: string, name: string, price: string) => menu.saveProduct(tx, s.storeId, { ...who, canChangePrice: true }, productSchema.parse({ categoryId: cat, name, description: '', price, sizes: [], groupIds: [], available: 'on' }), null);
    const burger = await mk(lanches, 'X-Burguer', '20,00');
    const soda = await mk(bebidas, 'Refrigerante', '6,00');
    await tx`UPDATE stores SET is_published = true WHERE id = ${s.storeId}`;
    return { areaId: area.id as string, burger, soda, lanches, bebidas };
  });
  return { ...s, who, ...ids };
}
type Shop = Awaited<ReturnType<typeof shop>>;
const place = (s: Shop, pickup = false) => withPlatform(tx => placeOrder(tx, s.slug, checkoutSchema.parse({
  idempotencyKey: randomUUID(), expectedTotalCents: 2600 + (pickup ? 0 : 500),
  items: [{ productId: s.burger, options: [], quantity: 1, notes: 'sem cebola' }, { productId: s.soda, options: [], quantity: 1, notes: '' }],
  name: 'Maria Cliente', phone: '11988887777', fulfillment: pickup ? 'retirada' : 'entrega', areaId: pickup ? null : s.areaId,
  street: 'Rua A', streetNumber: '10', payment: 'dinheiro', changeFor: '',
}), { ip: null }));
const inTx = <T>(s: Shop, fn: (tx: Parameters<Parameters<typeof withTenant>[1]>[0]) => Promise<T>) => withTenant(s.tenantId, fn);
const board = (s: Shop, st: string[] = []) => inTx(s, tx => kitchenBoard(tx, s.storeId, st));

describe('tela da cozinha', () => {
  it('mostra só confirmados e em preparo; cozinha avança até pronto (entrega) e pronto para retirar (retirada)', async () => {
    const s = await shop('kds-fluxo');
    const a = await place(s);
    const b = await place(s, true);
    expect(await board(s)).toHaveLength(0); // novos ainda não vão para a cozinha
    for (const id of [a.orderId, b.orderId]) await inTx(s, tx => admin.changeStatus(tx, s.storeId, s.who, id, 'novo', 'confirmado'));
    let list = await board(s);
    expect(list.map(o => o.status)).toEqual(['confirmado', 'confirmado']);
    expect(list[0].items.map(i => [i.name, i.notes])).toEqual([['X-Burguer', 'sem cebola'], ['Refrigerante', '']]);

    await inTx(s, tx => admin.kitchenStep(tx, s.storeId, s.who, a.orderId, 'confirmado'));
    await expect(inTx(s, tx => admin.kitchenStep(tx, s.storeId, s.who, a.orderId, 'confirmado'))).rejects.toThrow('mudou enquanto');
    expect((await inTx(s, tx => admin.kitchenStep(tx, s.storeId, s.who, a.orderId, 'em_preparo'))).status).toBe('pronto');
    await inTx(s, tx => admin.kitchenStep(tx, s.storeId, s.who, b.orderId, 'confirmado'));
    expect((await inTx(s, tx => admin.kitchenStep(tx, s.storeId, s.who, b.orderId, 'em_preparo'))).status).toBe('pronto_retirada');
    list = await board(s);
    expect(list).toHaveLength(0);
    // Pronto (entrega) continua no painel: o próximo passo é sair para entrega.
    await inTx(s, tx => admin.changeStatus(tx, s.storeId, s.who, a.orderId, 'pronto', 'saiu_entrega'));
    await expect(inTx(s, tx => admin.kitchenStep(tx, s.storeId, s.who, a.orderId, 'saiu_entrega'))).rejects.toThrow('não está na cozinha');
  });

  it('estação filtra os itens; pedido alterado aparece em destaque', async () => {
    const s = await shop('kds-estacao');
    const { orderId } = await place(s);
    await inTx(s, tx => admin.changeStatus(tx, s.storeId, s.who, orderId, 'novo', 'confirmado'));
    const [drinks] = await board(s, [s.bebidas]);
    expect(drinks.items.map(i => i.name)).toEqual(['Refrigerante']);
    expect(drinks.otherItems).toBe(1);
    const soda = (await inTx(s, tx => admin.loadStoreOrder(tx, s.storeId, orderId)))!.items.find(i => i.name === 'Refrigerante')!;
    await inTx(s, tx => edit.setItemQuantity(tx, s.storeId, s.who, orderId, 1, soda.id, 3));
    const [o] = await board(s);
    expect(o.editedAt).toBeInstanceOf(Date);
    expect(o.changes).toEqual(['Refrigerante: 1 → 3.']);
  });

  it('isolamento e papel da cozinha', async () => {
    const s = await shop('kds-a');
    const other = await shop('kds-b');
    const { orderId } = await place(s);
    await inTx(s, tx => admin.changeStatus(tx, s.storeId, s.who, orderId, 'novo', 'confirmado'));
    expect(await withTenant(other.tenantId, tx => kitchenBoard(tx, s.storeId, []))).toHaveLength(0);
    await expect(withTenant(other.tenantId, tx => admin.kitchenStep(tx, other.storeId, other.who, orderId, 'confirmado'))).rejects.toThrow('não encontrado');
    const cook = await withPlatform(async tx => loadTenantAccess(tx, await addMember(s.tenantId, 'cozinha', 'coz-kds'), s.tenantId));
    expect(can(cook!, 'cozinha.operar')).toBe(true);
    expect(can(cook!, 'pedidos.atualizar_status')).toBe(false);
  });
});
