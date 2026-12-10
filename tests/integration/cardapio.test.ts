import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { withPlatform, withTenant } from '@/server/db';
import { loadTenantAccess, requirePermission } from '@/server/authz/access';
import * as menu from '@/server/menu/service';
import { saveImage } from '@/server/media/storage';
import { productSchema, optionGroupSchema } from '@/lib/menu-validation';
import { addMember, newOwnerWithStore } from '../support/factory';

const product = (categoryId: string, extra: Record<string, unknown> = {}) =>
  productSchema.parse({ categoryId, name: 'X-Burguer', description: '', price: '25,90', sizes: [], groupIds: [], available: 'on', ...extra });

async function storeWithMenu(label: string) {
  const s = await newOwnerWithStore(label);
  const actor: menu.Actor = { tenantId: s.tenantId, userId: s.userId, canChangePrice: true };
  const ids = await withTenant(s.tenantId, async tx => {
    const categoryId = await menu.saveCategory(tx, s.storeId, actor, { name: 'Lanches', description: '', kind: 'normal', pizzaMaxFlavors: 2 });
    const groupId = await menu.saveOptionGroup(tx, s.storeId, actor, optionGroupSchema.parse({ name: 'Extras', minChoices: 0, maxChoices: 5, items: [{ name: 'Bacon', price: '4,00' }] }));
    const png = await sharp({ create: { width: 50, height: 50, channels: 3, background: '#c2410c' } }).png().toBuffer();
    const imageId = await saveImage(tx, { tenantId: s.tenantId, storeId: s.storeId, userId: s.userId }, png);
    const productId = await menu.saveProduct(tx, s.storeId, actor, product(categoryId, { groupIds: [groupId] }), imageId);
    await menu.saveProduct(tx, s.storeId, actor, product(categoryId, { name: 'Pizza', sizes: [{ name: 'Grande', price: '50' }] }), null);
    return { categoryId, groupId, imageId, productId };
  });
  return { ...s, actor, ...ids };
}

const TABLES = ['menu_categories', 'products', 'product_sizes', 'option_groups', 'option_items', 'product_option_groups', 'media_files', 'media_blobs'] as const;

describe('cardápio: isolamento entre lojas', () => {
  it('loja B não lê nenhuma tabela do cardápio de A', async () => {
    const a = await storeWithMenu('menu-a');
    const b = await newOwnerWithStore('menu-b');
    for (const t of TABLES) {
      const rows = await withTenant(b.tenantId, tx => tx`SELECT tenant_id FROM ${tx(t)}`);
      expect(rows.every(r => r.tenant_id === b.tenantId), t).toBe(true);
      const own = await withTenant(a.tenantId, tx => tx`SELECT count(*)::int AS n FROM ${tx(t)}`);
      expect(own[0].n, `${t} de A`).toBeGreaterThan(0);
    }
  });

  it('loja B não altera, arquiva, duplica nem esgota produtos de A', async () => {
    const a = await storeWithMenu('menu-a2');
    const b = await newOwnerWithStore('menu-b2');
    const bActor: menu.Actor = { tenantId: b.tenantId, userId: b.userId, canChangePrice: true };
    await withTenant(b.tenantId, async tx => {
      await expect(menu.setProductFlag(tx, b.storeId, bActor, a.productId, 'available', false)).rejects.toThrow(/não encontrado/);
      await expect(menu.duplicateProduct(tx, b.storeId, bActor, a.productId)).rejects.toThrow(/não encontrado/);
      await expect(menu.moveProduct(tx, b.storeId, a.productId, 1)).rejects.toThrow(/não encontrado/);
      await expect(menu.setCategoryVisible(tx, b.storeId, a.categoryId, false)).rejects.toThrow(/não encontrad/);
      await expect(menu.archiveOptionGroup(tx, b.storeId, bActor, a.groupId)).rejects.toThrow(/não encontrado/);
    });
    await withTenant(b.tenantId, async tx => expect(menu.setProductArchived(tx, b.storeId, bActor, a.productId, true)).rejects.toThrow(/não encontrado/));
    // Mesmo passando a loja de A, o RLS não deixa B enxergar as linhas.
    await withTenant(b.tenantId, async tx => expect(menu.saveProduct(tx, a.storeId, bActor, { ...product(a.categoryId), id: a.productId }, null)).rejects.toThrow());
    const [p] = await withTenant(a.tenantId, tx => tx`SELECT name, price_cents, is_available, archived_at FROM products WHERE id = ${a.productId}`);
    expect(p).toMatchObject({ name: 'X-Burguer', price_cents: 2590, is_available: true, archived_at: null });
  });

  it('loja B não cria produto na categoria, com o grupo ou com a foto de A', async () => {
    const a = await storeWithMenu('menu-a3');
    const b = await storeWithMenu('menu-b3');
    await withTenant(b.tenantId, async tx => {
      await expect(menu.saveProduct(tx, b.storeId, b.actor, product(a.categoryId), null)).rejects.toThrow(/Categoria inválida/);
      await expect(menu.saveProduct(tx, b.storeId, b.actor, product(b.categoryId, { groupIds: [a.groupId] }), null)).rejects.toThrow(/Grupo de adicionais inválido/);
      await expect(menu.saveProduct(tx, b.storeId, b.actor, product(b.categoryId), a.imageId)).rejects.toThrow(/Foto inválida/);
    });
  });

  it('inserção direta com tenant de outra loja é barrada pelo banco', async () => {
    const a = await storeWithMenu('menu-a4');
    const b = await newOwnerWithStore('menu-b4');
    await expect(withTenant(b.tenantId, tx => tx`INSERT INTO menu_categories (tenant_id, store_id, name) VALUES (${a.tenantId}, ${a.storeId}, 'x')`)).rejects.toThrow();
    // FK composta: categoria de B apontando para loja de A
    await expect(withTenant(b.tenantId, tx => tx`INSERT INTO menu_categories (tenant_id, store_id, name) VALUES (${b.tenantId}, ${a.storeId}, 'x')`)).rejects.toThrow();
    // produto de B apontando para categoria de A
    const [cat] = await withTenant(b.tenantId, tx => tx`INSERT INTO menu_categories (tenant_id, store_id, name) VALUES (${b.tenantId}, ${b.storeId}, 'ok') RETURNING id`);
    expect(cat.id).toBeTruthy();
    await expect(withPlatform(tx => tx`INSERT INTO products (tenant_id, store_id, category_id, name) VALUES (${b.tenantId}, ${b.storeId}, ${a.categoryId}, 'x')`)).rejects.toThrow();
  });
});

describe('cardápio: regras', () => {
  it('funcionário sem cardapio.editar é barrado no servidor', async () => {
    const a = await newOwnerWithStore('menu-perm');
    const attendant = await addMember(a.tenantId, 'atendente', 'menu-atendente');
    const access = await withPlatform(tx => loadTenantAccess(tx, attendant, a.tenantId));
    expect(() => requirePermission(access, 'cardapio.visualizar')).not.toThrow();
    expect(() => requirePermission(access, 'cardapio.editar')).toThrow(/permissão/);
  });

  it('alterar preço sem precos.alterar é recusado; outras edições passam; preço novo fica na auditoria', async () => {
    const a = await storeWithMenu('menu-preco');
    const noPrice = { ...a.actor, canChangePrice: false };
    await withTenant(a.tenantId, async tx => {
      await expect(menu.saveProduct(tx, a.storeId, noPrice, { ...product(a.categoryId, { price: '30,00' }), id: a.productId }, null)).rejects.toThrow(/alterar preços/);
    });
    await withTenant(a.tenantId, tx => menu.saveProduct(tx, a.storeId, noPrice, { ...product(a.categoryId, { name: 'X-Burguer da casa' }), id: a.productId }, null));
    await expect(withTenant(a.tenantId, tx => menu.saveProduct(tx, a.storeId, noPrice, product(a.categoryId), null))).rejects.toThrow(/definir preços/);
    await withTenant(a.tenantId, tx => menu.saveProduct(tx, a.storeId, a.actor, { ...product(a.categoryId, { price: '31,00' }), id: a.productId }, null));
    const logs = await withPlatform(tx => tx`SELECT metadata FROM audit_logs WHERE action = 'cardapio.preco_alterado' AND target_id = ${a.productId}`);
    expect(logs).toHaveLength(1);
    expect(logs[0].metadata).toMatchObject({ antes: { base: 2590 }, depois: { base: 3100 } });
  });

  it('tamanhos substituem o preço único; nomes repetidos são recusados', async () => {
    const a = await storeWithMenu('menu-tam');
    const d = product(a.categoryId, { sizes: [{ name: 'Média', price: '45' }, { name: 'Grande', price: '55,00' }] });
    const id = await withTenant(a.tenantId, tx => menu.saveProduct(tx, a.storeId, a.actor, d, null));
    const p = await withTenant(a.tenantId, tx => menu.getProduct(tx, a.storeId, id));
    expect(p.sizes.map(s => [s.name, s.price_cents])).toEqual([['Média', 4500], ['Grande', 5500]]);
    expect(() => product(a.categoryId, { sizes: [{ name: 'G', price: '1' }, { name: 'g', price: '2' }] })).toThrow();
  });

  it('adicionais: opção removida é arquivada, mínimo não passa do máximo', async () => {
    const a = await storeWithMenu('menu-add');
    const [g] = await withTenant(a.tenantId, tx => menu.listOptionGroups(tx, a.storeId));
    await withTenant(a.tenantId, tx => menu.saveOptionGroup(tx, a.storeId, a.actor, optionGroupSchema.parse({ id: g.id, name: 'Extras', minChoices: 0, maxChoices: 3, items: [{ name: 'Cheddar', price: '3,50' }] })));
    const items = await withTenant(a.tenantId, tx => tx`SELECT name, archived_at FROM option_items WHERE group_id = ${g.id} ORDER BY name`);
    expect(items.map(i => [i.name, !!i.archived_at])).toEqual([['Bacon', true], ['Cheddar', false]]);
    expect(() => optionGroupSchema.parse({ name: 'X', minChoices: 3, maxChoices: 1, items: [{ name: 'a', price: '0' }] })).toThrow();
  });

  it('duplicar copia tamanhos, adicionais e foto; a cópia nasce esgotada', async () => {
    const a = await storeWithMenu('menu-dup');
    const copy = await withTenant(a.tenantId, tx => menu.duplicateProduct(tx, a.storeId, a.actor, a.productId));
    const p = await withTenant(a.tenantId, tx => menu.getProduct(tx, a.storeId, copy));
    expect(p).toMatchObject({ name: 'X-Burguer (cópia)', is_available: false, image_id: a.imageId, group_ids: [a.groupId] });
  });

  it('categoria com produtos não é arquivada; produto arquivado sai da lista e volta', async () => {
    const a = await storeWithMenu('menu-arq');
    await expect(withTenant(a.tenantId, tx => menu.archiveCategory(tx, a.storeId, a.actor, a.categoryId))).rejects.toThrow(/Mova ou arquive/);
    await withTenant(a.tenantId, tx => menu.setProductArchived(tx, a.storeId, a.actor, a.productId, true));
    expect((await withTenant(a.tenantId, tx => menu.listProducts(tx, a.storeId))).map(p => p.name)).toEqual(['Pizza']);
    expect(await withTenant(a.tenantId, tx => menu.listProducts(tx, a.storeId, { archived: true }))).toHaveLength(1);
    await withTenant(a.tenantId, tx => menu.setProductArchived(tx, a.storeId, a.actor, a.productId, false));
    expect(await withTenant(a.tenantId, tx => menu.listProducts(tx, a.storeId))).toHaveLength(2);
  });

  it('ordenar troca a posição com a vizinha', async () => {
    const a = await storeWithMenu('menu-ord');
    const second = await withTenant(a.tenantId, tx => menu.saveProduct(tx, a.storeId, a.actor, product(a.categoryId, { name: 'Segundo' }), null));
    await withTenant(a.tenantId, tx => menu.moveProduct(tx, a.storeId, second, -1));
    const names = (await withTenant(a.tenantId, tx => menu.listProducts(tx, a.storeId))).map(p => p.name);
    expect(names).toEqual(['X-Burguer', 'Segundo', 'Pizza']);
  });
});
