import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { withPlatform, withTenant } from '@/server/db';
import * as menu from '@/server/menu/service';
import { placeOrder } from '@/server/orders/checkout';
import { loadStorefront } from '@/server/storefront/service';
import { checkoutSchema } from '@/lib/order-validation';
import { comboSchema, productSchema } from '@/lib/menu-validation';
import { OPTION_TEMPLATES } from '@/lib/menu-templates';
import { newOwnerWithStore } from '../support/factory';

process.env.APP_ENCRYPTION_KEY ??= 'chave-de-desenvolvimento-com-mais-de-32-caracteres';

/** Loja como no cadastro real (X-Burguer, refrigerante, Combo X-Burguer), publicada. */
async function shop(label: string) {
  const s = await newOwnerWithStore(label, { starterMenu: true });
  await withPlatform(tx => tx`UPDATE stores SET is_published = true WHERE id = ${s.storeId}`);
  const who = { tenantId: s.tenantId, userId: s.userId, canChangePrice: true };
  const ids = await withTenant(s.tenantId, async tx => {
    const rows = await tx`SELECT p.id, p.name, c.id AS category_id, c.name AS category FROM products p JOIN menu_categories c ON c.id = p.category_id WHERE p.store_id = ${s.storeId}`;
    const by = (n: string) => rows.find(r => r.name === n)!;
    return { burger: by('X-Burguer').id as string, soda: by('Refrigerante lata 350 ml').id as string, combo: by('Combo X-Burguer').id as string,
      lanches: by('X-Burguer').category_id as string, bebidas: by('Refrigerante lata 350 ml').category_id as string, combos: by('Combo X-Burguer').category_id as string };
  });
  return { ...s, who, ...ids };
}
type Shop = Awaited<ReturnType<typeof shop>>;

const newProduct = (s: Shop, categoryId: string, name: string, price: string, extra: Record<string, unknown> = {}) =>
  withTenant(s.tenantId, tx => menu.saveProduct(tx, s.storeId, s.who, productSchema.parse({ categoryId, name, description: '', price, sizes: [], groupIds: [], available: 'on', ...extra }), null));

const comboInput = (s: Shop, o: { id?: string; price?: string; compareAt?: string; steps: { name: string; min?: number; max?: number; items: { productId: string; extra?: string }[] }[] }) =>
  comboSchema.parse({ id: o.id, categoryId: s.combos, name: 'Combo Casa', description: 'Lanche + bebida', price: o.price ?? '32,00', compareAt: o.compareAt ?? '',
    steps: o.steps.map(st => ({ min: 1, max: 1, ...st })), groupIds: [], available: 'on' });

const storefront = (s: Shop) => withPlatform(tx => loadStorefront(tx, s.slug));
const findProduct = async (s: Shop, id: string) => (await storefront(s))!.categories.flatMap(c => c.products).find(p => p.id === id);

const order = (s: Shop, productId: string, options: { groupId: string; itemId: string }[], expected: number) => checkoutSchema.parse({
  idempotencyKey: randomUUID(), expectedTotalCents: expected, items: [{ productId, options, quantity: 1 }],
  name: 'Ana Cliente', phone: '11977776666', fulfillment: 'retirada', areaId: null,
  street: '', streetNumber: '', complement: '', reference: '', payment: 'dinheiro', changeFor: '', notes: '',
});

describe('combo do cardápio inicial', () => {
  it('aparece na vitrine como combo, com preço "de/por" e as etapas já preenchidas', async () => {
    const s = await shop('combo-inicial');
    const p = (await findProduct(s, s.combo))!;
    expect(p).toMatchObject({ name: 'Combo X-Burguer', priceCents: 2990, compareAtCents: 3100, combo: true, available: true });
    expect(p.groups.map(g => [g.name, g.min, g.max, g.items.map(i => [i.name, i.priceCents])])).toEqual([
      ['Lanche', 1, 1, [['X-Burguer', 0]]], ['Bebida', 1, 1, [['Refrigerante lata 350 ml', 0]]],
    ]);
  });

  it('é vendido pelo preço do combo e o pedido guarda o que foi escolhido em cada etapa', async () => {
    const s = await shop('combo-venda');
    const p = (await findProduct(s, s.combo))!;
    const opts = p.groups.map(g => ({ groupId: g.id, itemId: g.items[0].id }));
    const r = await withPlatform(tx => placeOrder(tx, s.slug, order(s, s.combo, opts, 2990), { ip: null }));
    const lines = await withPlatform(tx => tx`SELECT i.name, i.unit_price_cents, o.group_name, o.option_name FROM order_items i JOIN order_item_options o ON o.order_item_id = i.id WHERE i.order_id = ${r.orderId} ORDER BY o.position`);
    expect(lines.map(l => [l.name, l.unit_price_cents, l.group_name, l.option_name])).toEqual([
      ['Combo X-Burguer', 2990, 'Lanche', 'X-Burguer'], ['Combo X-Burguer', 2990, 'Bebida', 'Refrigerante lata 350 ml'],
    ]);
    // sem escolher a bebida não fecha
    await expect(withPlatform(tx => placeOrder(tx, s.slug, order(s, s.combo, opts.slice(0, 1), 2990), { ip: null }))).rejects.toThrow(/Bebida/i);
  });
});

describe('montar combo', () => {
  it('etapas com produtos do cardápio e valor a mais na troca', async () => {
    const s = await shop('combo-montar');
    const suco = await newProduct(s, s.bebidas, 'Suco natural', '9,00');
    const id = await withTenant(s.tenantId, tx => menu.saveCombo(tx, s.storeId, s.who, comboInput(s, { compareAt: '40,00', steps: [
      { name: 'Escolha o lanche', items: [{ productId: s.burger }] },
      { name: 'Escolha a bebida', items: [{ productId: s.soda }, { productId: suco, extra: '2,00' }] },
    ] }), null));
    const p = (await findProduct(s, id))!;
    expect(p).toMatchObject({ combo: true, priceCents: 3200, compareAtCents: 4000 });
    const [lanche, bebida] = p.groups;
    const sucoItem = bebida.items.find(i => i.name === 'Suco natural')!;
    expect(sucoItem.priceCents).toBe(200);
    // com suco: 32,00 + 2,00
    const r = await withPlatform(tx => placeOrder(tx, s.slug, order(s, id, [{ groupId: lanche.id, itemId: lanche.items[0].id }, { groupId: bebida.id, itemId: sucoItem.id }], 3400), { ip: null }));
    const [o] = await withPlatform(tx => tx`SELECT total_cents FROM orders WHERE id = ${r.orderId}`);
    expect(o.total_cents).toBe(3400);
    // a edição relê as etapas como foram salvas
    const c = await withTenant(s.tenantId, tx => menu.getCombo(tx, s.storeId, id));
    expect(c.steps.map(st => [st.name, st.items.map(i => [i.productId, i.extraCents])])).toEqual([
      ['Escolha o lanche', [[s.burger, 0]]], ['Escolha a bebida', [[s.soda, 0], [suco, 200]]],
    ]);
  });

  it('opção segue o produto: esgotou some da escolha; etapa obrigatória sem opção deixa o combo esgotado', async () => {
    const s = await shop('combo-esgotado');
    const suco = await newProduct(s, s.bebidas, 'Suco natural', '9,00');
    const id = await withTenant(s.tenantId, tx => menu.saveCombo(tx, s.storeId, s.who, comboInput(s, { steps: [
      { name: 'Lanche', items: [{ productId: s.burger }] }, { name: 'Bebida', items: [{ productId: s.soda }, { productId: suco }] },
    ] }), null));
    await withTenant(s.tenantId, tx => menu.setProductFlag(tx, s.storeId, s.who, s.soda, 'available', false));
    let p = (await findProduct(s, id))!;
    expect(p.available).toBe(true);
    expect(p.groups[1].items.map(i => i.name)).toEqual(['Suco natural']);
    await withTenant(s.tenantId, tx => menu.setProductArchived(tx, s.storeId, s.who, s.burger, true));
    p = (await findProduct(s, id))!;
    expect(p.available).toBe(false);
  });

  it('recusa preço "de" menor que o preço, produto com tamanhos, outro combo e produto de outra loja', async () => {
    const s = await shop('combo-regras');
    const other = await shop('combo-regras-outra');
    expect(() => comboInput(s, { price: '30,00', compareAt: '25,00', steps: [{ name: 'Lanche', items: [{ productId: s.burger }] }] })).toThrow(/maior que o preço/);
    expect(() => comboInput(s, { steps: [] })).toThrow(/pelo menos uma etapa/);
    expect(() => comboInput(s, { steps: [{ name: 'Lanche', items: [] }] })).toThrow(/pelo menos um produto/);
    const sized = await withTenant(s.tenantId, tx => menu.saveProduct(tx, s.storeId, s.who, productSchema.parse({ categoryId: s.lanches, name: 'Batata', description: '', sizes: [{ name: 'P', price: '8,00' }, { name: 'G', price: '12,00' }], groupIds: [], available: 'on' }), null));
    for (const bad of [sized, s.combo, other.burger])
      await expect(withTenant(s.tenantId, tx => menu.saveCombo(tx, s.storeId, s.who, comboInput(s, { steps: [{ name: 'X', items: [{ productId: bad }] }] }), null))).rejects.toThrow(/não pode entrar no combo/);
  });

  it('sem permissão de preço não cria nem muda preço de combo', async () => {
    const s = await shop('combo-preco');
    const noPrice = { ...s.who, canChangePrice: false };
    const steps = [{ name: 'Lanche', items: [{ productId: s.burger }] }];
    await expect(withTenant(s.tenantId, tx => menu.saveCombo(tx, s.storeId, noPrice, comboInput(s, { steps }), null))).rejects.toThrow(/permissão/);
    await expect(withTenant(s.tenantId, tx => menu.saveCombo(tx, s.storeId, noPrice, comboInput(s, { id: s.combo, price: '19,90', steps }), null))).rejects.toThrow(/permissão/);
  });

  it('etapas do combo não viram adicionais soltos: não aparecem na lista nem entram em outro produto', async () => {
    const s = await shop('combo-etapas');
    const groups = await withTenant(s.tenantId, tx => menu.listOptionGroups(tx, s.storeId));
    expect(groups).toEqual([]);
    const [step] = await withTenant(s.tenantId, tx => tx`SELECT id FROM option_groups WHERE owner_product_id = ${s.combo}`);
    await expect(newProduct(s, s.lanches, 'X-Salada', '22,00', { groupIds: [step.id] })).rejects.toThrow(/Grupo de adicionais inválido/);
    await expect(withTenant(s.tenantId, tx => menu.archiveOptionGroup(tx, s.storeId, s.who, step.id))).rejects.toThrow(/não encontrado/);
    // e o combo não é editado pela tela de produto comum
    await expect(withTenant(s.tenantId, tx => menu.saveProduct(tx, s.storeId, s.who, { ...productSchema.parse({ categoryId: s.combos, name: 'Combo', description: '', price: '10,00', sizes: [], groupIds: [], available: 'on' }), id: s.combo }, null))).rejects.toThrow(/combo/);
  });

  it('duplicar um combo cria etapas próprias para a cópia', async () => {
    const s = await shop('combo-duplicar');
    const copy = await withTenant(s.tenantId, tx => menu.duplicateProduct(tx, s.storeId, s.who, s.combo));
    const owners = await withTenant(s.tenantId, tx => tx`SELECT owner_product_id, count(*)::int AS n FROM option_groups WHERE owner_product_id IS NOT NULL AND archived_at IS NULL GROUP BY 1`);
    expect(Object.fromEntries(owners.map(o => [o.owner_product_id, o.n]))).toEqual({ [s.combo]: 2, [copy]: 2 });
    const c = await withTenant(s.tenantId, tx => menu.getCombo(tx, s.storeId, copy));
    expect(c.steps.map(st => st.name)).toEqual(['Lanche', 'Bebida']);
  });
});

describe('promoção "de/por" em produto comum', () => {
  it('salva o preço "de" e recusa quando não é maior que o preço', async () => {
    const s = await shop('promo');
    const id = await newProduct(s, s.lanches, 'X-Bacon', '27,00', { compareAt: '32,00' });
    expect((await findProduct(s, id))!.compareAtCents).toBe(3200);
    expect(() => productSchema.parse({ categoryId: s.lanches, name: 'X', description: '', price: '20,00', compareAt: '20,00', sizes: [], groupIds: [] })).toThrow(/maior que o preço/);
  });
});

describe('modelos prontos de adicionais', () => {
  it('cria o grupo com as opções sugeridas e não duplica', async () => {
    const s = await shop('modelos');
    await withTenant(s.tenantId, tx => menu.createOptionGroupFromTemplate(tx, s.storeId, s.who, 'adicionais'));
    const [g] = await withTenant(s.tenantId, tx => menu.listOptionGroups(tx, s.storeId));
    expect(g.name).toBe(OPTION_TEMPLATES.adicionais.name);
    expect(g.items.map(i => [i.name, i.price_cents])).toEqual(OPTION_TEMPLATES.adicionais.items.map(i => [i.name, i.priceCents]));
    await expect(withTenant(s.tenantId, tx => menu.createOptionGroupFromTemplate(tx, s.storeId, s.who, 'adicionais'))).rejects.toThrow(/já tem o grupo/);
  });
});
