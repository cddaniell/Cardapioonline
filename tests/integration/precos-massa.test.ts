import { describe, expect, it } from 'vitest';
import { withPlatform, withTenant } from '@/server/db';
import * as menu from '@/server/menu/service';
import { productSchema, bulkPriceSchema } from '@/lib/menu-validation';
import { newOwnerWithStore } from '../support/factory';

process.env.APP_ENCRYPTION_KEY ??= 'chave-de-desenvolvimento-com-mais-de-32-caracteres';

async function shop(label: string) {
  const s = await newOwnerWithStore(label);
  const actor = { tenantId: s.tenantId, userId: s.userId, canChangePrice: true };
  const ids = await withTenant(s.tenantId, async tx => {
    const lanches = await menu.saveCategory(tx, s.storeId, actor, { name: 'Lanches', description: '', kind: 'normal', pizzaMaxFlavors: 2 });
    const pizzas = await menu.saveCategory(tx, s.storeId, actor, { name: 'Pizzas', description: '', kind: 'pizza', pizzaMaxFlavors: 2 });
    const mk = (cat: string, name: string, extra: Record<string, unknown>) => menu.saveProduct(tx, s.storeId, actor, productSchema.parse({ categoryId: cat, name, description: '', price: '20,00', sizes: [], groupIds: [], available: 'on', ...extra }), null);
    const burger = await mk(lanches, 'X-Burguer', { price: '20,00', compareAt: '21,00' });
    const fries = await mk(lanches, 'Batata', { price: '10,00' });
    const calabresa = await mk(pizzas, 'Calabresa', { price: '0', sizes: [{ name: 'Média', price: '40' }, { name: 'Grande', price: '50' }] });
    return { lanches, pizzas, burger, fries, calabresa };
  });
  return { ...s, actor, ...ids };
}
const prices = (s: { storeId: string }) => withPlatform(async tx => ({
  products: Object.fromEntries((await tx`SELECT name, price_cents, compare_at_cents FROM products WHERE store_id = ${s.storeId} ORDER BY name`).map(r => [r.name, [r.price_cents, r.compare_at_cents]])),
  sizes: (await tx`SELECT z.name, z.price_cents FROM product_sizes z WHERE z.store_id = ${s.storeId} ORDER BY z.price_cents`).map(r => [r.name, r.price_cents]),
}));

describe('reajuste de preços em massa', () => {
  it('categoria: muda produtos, tira promoção que ficou inválida, não mexe em outra categoria; auditado', async () => {
    const s = await shop('massa-cat');
    const r = await withTenant(s.tenantId, tx => menu.adjustPrices(tx, s.storeId, s.actor, bulkPriceSchema.parse({ categoryId: s.lanches, direction: 'aumentar', mode: 'percentual', amount: '10' })));
    expect(r).toEqual({ products: 2, sizes: 0, promoOff: 1 });
    const p = await prices(s);
    expect(p.products['X-Burguer']).toEqual([2200, null]); // "de" 21,00 deixou de ser maior que 22,00
    expect(p.products['Batata']).toEqual([1100, null]);
    expect(p.sizes).toEqual([['Média', 4000], ['Grande', 5000]]);
    const [log] = await withPlatform(tx => tx`SELECT metadata FROM audit_logs WHERE tenant_id = ${s.tenantId} AND action = 'cardapio.precos_em_massa'`);
    expect(log.metadata).toMatchObject({ produtos: 2, modo: 'percentual', valor: 1000, promocoes_retiradas: 1 });
  });

  it('cardápio todo inclui tamanhos; preço negativo recusa tudo; sem permissão de preço recusa', async () => {
    const s = await shop('massa-tudo');
    await withTenant(s.tenantId, tx => menu.adjustPrices(tx, s.storeId, s.actor, bulkPriceSchema.parse({ direction: 'diminuir', mode: 'valor', amount: '5' })));
    let p = await prices(s);
    expect(p.products['Batata'][0]).toBe(500);
    expect(p.sizes).toEqual([['Média', 3500], ['Grande', 4500]]);
    await expect(withTenant(s.tenantId, tx => menu.adjustPrices(tx, s.storeId, s.actor, bulkPriceSchema.parse({ direction: 'diminuir', mode: 'valor', amount: '6' }))))
      .rejects.toThrow('ficaria negativo em: ');
    p = await prices(s);
    expect(p.products['Batata'][0]).toBe(500); // nada mudou
    await expect(withTenant(s.tenantId, tx => menu.adjustPrices(tx, s.storeId, { ...s.actor, canChangePrice: false }, bulkPriceSchema.parse({ direction: 'aumentar', mode: 'valor', amount: '1' }))))
      .rejects.toThrow('permissão');
  });

  it('isolamento: outra loja não reajusta a categoria de quem não é dela', async () => {
    const a = await shop('massa-a');
    const b = await shop('massa-b');
    await expect(withTenant(b.tenantId, tx => menu.adjustPrices(tx, b.storeId, b.actor, bulkPriceSchema.parse({ categoryId: a.lanches, direction: 'aumentar', mode: 'valor', amount: '1' }))))
      .rejects.toThrow('Categoria não encontrada');
    await withTenant(b.tenantId, tx => menu.adjustPrices(tx, a.storeId, b.actor, bulkPriceSchema.parse({ direction: 'aumentar', mode: 'valor', amount: '1' }))).catch(() => null);
    expect((await prices(a)).products['Batata'][0]).toBe(1000);
  });
});
