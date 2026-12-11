import type { PizzaRule } from '@/lib/cart';
import type { Tx } from '../db';
import { AppError } from '../errors';
import { audit } from '../audit';
import { mediaUrl } from '../media/storage';
import type { ComboInput, OptionGroupInput, ProductInput } from '@/lib/menu-validation';
import { OPTION_TEMPLATES, type OptionTemplateKey } from '@/lib/menu-templates';

/**
 * Regras do cadastro do cardápio. Todas as funções recebem `tx` aberto com `withTenant`:
 * o RLS só deixa ver e gravar linhas do tenant da sessão. Ainda assim, cada consulta
 * filtra por `store_id`, e os vínculos são verificados (categoria, grupos e foto da mesma loja).
 */
export interface Actor { tenantId: string; userId: string; canChangePrice: boolean; ip?: string | null }

const notFound = (what: string) => new AppError('nao_encontrado', `${what} não encontrado.`);

/** Loja principal do tenant (hoje cada estabelecimento tem uma loja). */
export async function currentStore(tx: Tx) {
  const [s] = await tx<{ id: string; name: string; slug: string; pizza_price_rule: PizzaRule }[]>`
    SELECT id, name, slug, pizza_price_rule FROM stores WHERE deleted_at IS NULL ORDER BY created_at LIMIT 1`;
  if (!s) throw notFound('Loja');
  return s;
}

// Categorias ----------------------------------------------------------------------------------

export async function listCategories(tx: Tx, storeId: string, includeArchived = false) {
  return tx<{ id: string; name: string; description: string; kind: 'normal' | 'pizza'; pizza_max_flavors: number; position: number; is_visible: boolean; archived_at: Date | null }[]>`
    SELECT id, name, description, kind, pizza_max_flavors, position, is_visible, archived_at FROM menu_categories
    WHERE store_id = ${storeId} AND (${includeArchived} OR archived_at IS NULL) ORDER BY position, created_at`;
}

export async function saveCategory(tx: Tx, storeId: string, a: Actor, d: { id?: string; name: string; description: string; kind: 'normal' | 'pizza'; pizzaMaxFlavors: number }) {
  if (d.id) {
    const r = await tx`UPDATE menu_categories SET name = ${d.name}, description = ${d.description}, kind = ${d.kind}, pizza_max_flavors = ${d.pizzaMaxFlavors}
      WHERE id = ${d.id} AND store_id = ${storeId} AND archived_at IS NULL`;
    if (r.count === 0) throw notFound('Categoria');
    return d.id;
  }
  const [{ n }] = await tx`SELECT count(*)::int AS n FROM menu_categories WHERE store_id = ${storeId} AND archived_at IS NULL`;
  if (n >= 60) throw new AppError('limite', 'Limite de 60 categorias.');
  const [c] = await tx`INSERT INTO menu_categories (tenant_id, store_id, name, description, kind, pizza_max_flavors, position)
    VALUES (${a.tenantId}, ${storeId}, ${d.name}, ${d.description}, ${d.kind}, ${d.pizzaMaxFlavors},
      (SELECT coalesce(max(position), 0) + 1 FROM menu_categories WHERE store_id = ${storeId})) RETURNING id`;
  await audit(tx, { tenantId: a.tenantId, actorUserId: a.userId, action: 'cardapio.categoria_criada', targetType: 'menu_category', targetId: c.id, ip: a.ip });
  return c.id as string;
}

export async function setCategoryVisible(tx: Tx, storeId: string, id: string, visible: boolean) {
  const r = await tx`UPDATE menu_categories SET is_visible = ${visible} WHERE id = ${id} AND store_id = ${storeId} AND archived_at IS NULL`;
  if (r.count === 0) throw notFound('Categoria');
}

/** Arquiva a categoria. Só se não tiver produtos ativos (para nenhum produto sumir sem querer). */
export async function archiveCategory(tx: Tx, storeId: string, a: Actor, id: string) {
  const [{ n }] = await tx`SELECT count(*)::int AS n FROM products WHERE category_id = ${id} AND store_id = ${storeId} AND archived_at IS NULL`;
  if (n > 0) throw new AppError('conflito', 'Mova ou arquive os produtos desta categoria antes.');
  const r = await tx`UPDATE menu_categories SET archived_at = now() WHERE id = ${id} AND store_id = ${storeId} AND archived_at IS NULL`;
  if (r.count === 0) throw notFound('Categoria');
  await audit(tx, { tenantId: a.tenantId, actorUserId: a.userId, action: 'cardapio.categoria_arquivada', targetType: 'menu_category', targetId: id, ip: a.ip });
}

/** Troca de lugar com a vizinha de cima (-1) ou de baixo (+1) e renumera tudo em sequência. */
async function move(tx: Tx, table: 'menu_categories' | 'products', scope: { storeId: string; categoryId?: string }, id: string, dir: -1 | 1) {
  const rows = table === 'menu_categories'
    ? await tx`SELECT id FROM menu_categories WHERE store_id = ${scope.storeId} AND archived_at IS NULL ORDER BY position, created_at FOR UPDATE`
    : await tx`SELECT id FROM products WHERE store_id = ${scope.storeId} AND category_id = ${scope.categoryId!} AND archived_at IS NULL ORDER BY position, created_at FOR UPDATE`;
  const ids = rows.map(r => r.id as string);
  const i = ids.indexOf(id);
  if (i < 0) throw notFound(table === 'products' ? 'Produto' : 'Categoria');
  const j = i + dir;
  if (j < 0 || j >= ids.length) return;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  await tx`UPDATE ${tx(table)} AS t SET position = v.pos FROM (SELECT unnest(${ids}::uuid[]) AS id, generate_series(1, ${ids.length}) AS pos) v WHERE t.id = v.id`;
}

export const moveCategory = (tx: Tx, storeId: string, id: string, dir: -1 | 1) => move(tx, 'menu_categories', { storeId }, id, dir);

// Produtos ------------------------------------------------------------------------------------

export interface ProductRow {
  id: string; category_id: string; name: string; description: string; price_cents: number; position: number;
  kind: 'produto' | 'combo'; compare_at_cents: number | null;
  is_featured: boolean; is_available: boolean; archived_at: Date | null; image_id: string | null;
  image: { storage: string; key_large: string; key_small: string } | null;
  sizes: { id: string; name: string; price_cents: number }[]; group_ids: string[];
}

export async function listProducts(tx: Tx, storeId: string, opts: { archived?: boolean } = {}) {
  const rows = await tx<ProductRow[]>`
    SELECT p.id, p.category_id, p.name, p.description, p.price_cents, p.position, p.kind, p.compare_at_cents, p.is_featured, p.is_available, p.archived_at, p.image_id,
      CASE WHEN m.id IS NULL THEN NULL ELSE json_build_object('storage', m.storage, 'key_large', m.key_large, 'key_small', m.key_small) END AS image,
      coalesce((SELECT json_agg(json_build_object('id', s.id, 'name', s.name, 'price_cents', s.price_cents) ORDER BY s.position) FROM product_sizes s WHERE s.product_id = p.id), '[]') AS sizes,
      coalesce((SELECT array_agg(g.group_id ORDER BY g.position) FROM product_option_groups g WHERE g.product_id = p.id), '{}') AS group_ids
    FROM products p LEFT JOIN media_files m ON m.id = p.image_id
    WHERE p.store_id = ${storeId} AND (p.archived_at IS NOT NULL) = ${!!opts.archived}
    ORDER BY p.position, p.created_at`;
  return rows.map(r => ({ ...r, imageUrl: mediaUrl(r.image, 'small'), imageLargeUrl: mediaUrl(r.image, 'large') }));
}

export async function getProduct(tx: Tx, storeId: string, id: string) {
  const [p] = (await listProducts(tx, storeId)).filter(p => p.id === id);
  if (p) return p;
  const [arch] = (await listProducts(tx, storeId, { archived: true })).filter(p => p.id === id);
  if (!arch) throw notFound('Produto');
  return arch;
}

/** Garante que categoria, grupos e foto pertencem a esta loja (além do RLS e das FKs compostas). */
async function checkRefs(tx: Tx, storeId: string, d: { categoryId: string; groupIds: string[] }, imageId: string | null) {
  const [cat] = await tx`SELECT 1 FROM menu_categories WHERE id = ${d.categoryId} AND store_id = ${storeId} AND archived_at IS NULL`;
  if (!cat) throw new AppError('invalido', 'Categoria inválida.');
  if (d.groupIds.length) {
    const [{ n }] = await tx`SELECT count(*)::int AS n FROM option_groups WHERE id = ANY(${d.groupIds}::uuid[]) AND store_id = ${storeId} AND archived_at IS NULL AND owner_product_id IS NULL`;
    if (n !== new Set(d.groupIds).size) throw new AppError('invalido', 'Grupo de adicionais inválido.');
  }
  if (imageId) {
    const [img] = await tx`SELECT 1 FROM media_files WHERE id = ${imageId} AND store_id = ${storeId}`;
    if (!img) throw new AppError('invalido', 'Foto inválida.');
  }
}

const priceKey = (base: number, sizes: { name: string; priceCents: number }[], compareAt: number | null = null) =>
  JSON.stringify({ base: sizes.length ? null : base, sizes: sizes.map(s => [s.name, s.priceCents]), ...(compareAt ? { de: compareAt } : {}) });

/**
 * Cria ou altera um produto. Qualquer preço novo ou diferente exige `precos.alterar`
 * e fica na auditoria com o valor anterior e o novo.
 */
export async function saveProduct(tx: Tx, storeId: string, a: Actor, d: ProductInput, imageId: string | null) {
  await checkRefs(tx, storeId, d, imageId);
  const newPrice = priceKey(d.priceCents, d.sizes, d.compareAtCents);
  let id = d.id;
  if (id) {
    const [cur] = await tx`SELECT p.price_cents, p.compare_at_cents, p.kind, p.image_id,
        coalesce((SELECT json_agg(json_build_object('name', s.name, 'priceCents', s.price_cents) ORDER BY s.position) FROM product_sizes s WHERE s.product_id = p.id), '[]') AS sizes
      FROM products p WHERE p.id = ${id} AND p.store_id = ${storeId} AND p.archived_at IS NULL FOR UPDATE`;
    if (!cur) throw notFound('Produto');
    if (cur.kind === 'combo') throw new AppError('conflito', 'Este produto é um combo: edite pela tela do combo.');
    const oldPrice = priceKey(cur.price_cents, cur.sizes, cur.compare_at_cents);
    if (oldPrice !== newPrice) {
      if (!a.canChangePrice) throw new AppError('proibido', 'Você não tem permissão para alterar preços.');
      await audit(tx, { tenantId: a.tenantId, actorUserId: a.userId, action: 'cardapio.preco_alterado', targetType: 'product', targetId: id, metadata: { antes: JSON.parse(oldPrice), depois: JSON.parse(newPrice) }, ip: a.ip });
    }
    const image = d.removeImage ? null : imageId ?? cur.image_id;
    await tx`UPDATE products SET category_id = ${d.categoryId}, name = ${d.name}, description = ${d.description}, price_cents = ${d.priceCents}, compare_at_cents = ${d.compareAtCents},
      image_id = ${image}, is_featured = ${d.featured},
      -- Estoque zerado segura o produto como esgotado até entrar mercadoria.
      is_available = ${d.available} AND NOT (stock_tracked AND stock_qty = 0), sold_out_by_stock = sold_out_by_stock AND NOT ${d.available}
      WHERE id = ${id}`;
    await tx`DELETE FROM product_sizes WHERE product_id = ${id}`;
    await tx`DELETE FROM product_option_groups WHERE product_id = ${id}`;
    await audit(tx, { tenantId: a.tenantId, actorUserId: a.userId, action: 'cardapio.produto_alterado', targetType: 'product', targetId: id, ip: a.ip });
  } else {
    if (!a.canChangePrice) throw new AppError('proibido', 'Você não tem permissão para definir preços.');
    const [{ n }] = await tx`SELECT count(*)::int AS n FROM products WHERE store_id = ${storeId} AND archived_at IS NULL`;
    if (n >= 1000) throw new AppError('limite', 'Limite de 1.000 produtos ativos.');
    const [p] = await tx`INSERT INTO products (tenant_id, store_id, category_id, name, description, price_cents, compare_at_cents, image_id, is_featured, is_available, position)
      VALUES (${a.tenantId}, ${storeId}, ${d.categoryId}, ${d.name}, ${d.description}, ${d.priceCents}, ${d.compareAtCents}, ${imageId}, ${d.featured}, ${d.available},
        (SELECT coalesce(max(position), 0) + 1 FROM products WHERE store_id = ${storeId} AND category_id = ${d.categoryId})) RETURNING id`;
    id = p.id as string;
    await audit(tx, { tenantId: a.tenantId, actorUserId: a.userId, action: 'cardapio.produto_criado', targetType: 'product', targetId: id, metadata: { preco: JSON.parse(newPrice) }, ip: a.ip });
  }
  for (const [i, s] of d.sizes.entries())
    await tx`INSERT INTO product_sizes (tenant_id, store_id, product_id, name, price_cents, position) VALUES (${a.tenantId}, ${storeId}, ${id}, ${s.name}, ${s.priceCents}, ${i + 1})`;
  for (const [i, g] of [...new Set(d.groupIds)].entries())
    await tx`INSERT INTO product_option_groups (tenant_id, store_id, product_id, group_id, position) VALUES (${a.tenantId}, ${storeId}, ${id}, ${g}, ${i + 1})`;
  return id!;
}

export async function setProductFlag(tx: Tx, storeId: string, a: Actor, id: string, flag: 'available' | 'featured', value: boolean) {
  if (flag === 'available' && value) {
    const [p] = await tx`SELECT stock_tracked, stock_qty FROM products WHERE id = ${id} AND store_id = ${storeId} AND archived_at IS NULL`;
    if (p?.stock_tracked && p.stock_qty === 0) throw new AppError('invalido', 'O estoque deste produto está zerado. Registre a entrada em Estoque e ele volta sozinho.');
  }
  // Esgotar à mão desliga a volta automática pelo estoque (a loja decide quando voltar).
  const r = flag === 'available'
    ? await tx`UPDATE products SET is_available = ${value}, sold_out_by_stock = false WHERE id = ${id} AND store_id = ${storeId} AND archived_at IS NULL`
    : await tx`UPDATE products SET is_featured = ${value} WHERE id = ${id} AND store_id = ${storeId} AND archived_at IS NULL`;
  if (r.count === 0) throw notFound('Produto');
  if (flag === 'available') await audit(tx, { tenantId: a.tenantId, actorUserId: a.userId, action: value ? 'cardapio.produto_disponivel' : 'cardapio.produto_esgotado', targetType: 'product', targetId: id, ip: a.ip });
}

export async function moveProduct(tx: Tx, storeId: string, id: string, dir: -1 | 1) {
  const [p] = await tx`SELECT category_id FROM products WHERE id = ${id} AND store_id = ${storeId} AND archived_at IS NULL`;
  if (!p) throw notFound('Produto');
  await move(tx, 'products', { storeId, categoryId: p.category_id }, id, dir);
}

/** Duplica com tamanhos, adicionais e foto, logo abaixo do original. A cópia nasce esgotada para a loja revisar antes de vender. */
export async function duplicateProduct(tx: Tx, storeId: string, a: Actor, id: string) {
  const [src] = await tx`SELECT * FROM products WHERE id = ${id} AND store_id = ${storeId} AND archived_at IS NULL`;
  if (!src) throw notFound('Produto');
  const name = `${src.name} (cópia)`.slice(0, 80);
  const [p] = await tx`INSERT INTO products (tenant_id, store_id, category_id, name, description, price_cents, compare_at_cents, kind, image_id, is_featured, is_available, position)
    VALUES (${a.tenantId}, ${storeId}, ${src.category_id}, ${name}, ${src.description}, ${src.price_cents}, ${src.compare_at_cents}, ${src.kind}, ${src.image_id}, false, false, ${src.position})
    RETURNING id`;
  await tx`INSERT INTO product_sizes (tenant_id, store_id, product_id, name, price_cents, position)
    SELECT tenant_id, store_id, ${p.id}, name, price_cents, position FROM product_sizes WHERE product_id = ${id}`;
  // Adicionais compartilhados: a cópia usa os mesmos grupos. Etapas do combo: a cópia ganha as suas.
  await tx`INSERT INTO product_option_groups (tenant_id, store_id, product_id, group_id, position)
    SELECT pg.tenant_id, pg.store_id, ${p.id}, pg.group_id, pg.position FROM product_option_groups pg JOIN option_groups g ON g.id = pg.group_id
    WHERE pg.product_id = ${id} AND g.owner_product_id IS NULL`;
  const steps = await tx`SELECT g.id, g.name, g.min_choices, g.max_choices, pg.position FROM product_option_groups pg JOIN option_groups g ON g.id = pg.group_id
    WHERE pg.product_id = ${id} AND g.owner_product_id = ${id} AND g.archived_at IS NULL ORDER BY pg.position`;
  for (const st of steps) {
    const [g] = await tx`INSERT INTO option_groups (tenant_id, store_id, name, min_choices, max_choices, owner_product_id)
      VALUES (${a.tenantId}, ${storeId}, ${st.name}, ${st.min_choices}, ${st.max_choices}, ${p.id}) RETURNING id`;
    await tx`INSERT INTO option_items (tenant_id, store_id, group_id, name, price_cents, is_available, position, product_id)
      SELECT tenant_id, store_id, ${g.id}, name, price_cents, is_available, position, product_id FROM option_items WHERE group_id = ${st.id} AND archived_at IS NULL`;
    await tx`INSERT INTO product_option_groups (tenant_id, store_id, product_id, group_id, position) VALUES (${a.tenantId}, ${storeId}, ${p.id}, ${g.id}, ${st.position})`;
  }
  await audit(tx, { tenantId: a.tenantId, actorUserId: a.userId, action: 'cardapio.produto_duplicado', targetType: 'product', targetId: p.id, metadata: { origem: id }, ip: a.ip });
  return p.id as string;
}

/** Produtos nunca são apagados: arquivar tira do cardápio e preserva pedidos antigos. */
export async function setProductArchived(tx: Tx, storeId: string, a: Actor, id: string, archived: boolean) {
  if (!archived) {
    const [p] = await tx`SELECT c.archived_at FROM products p JOIN menu_categories c ON c.id = p.category_id WHERE p.id = ${id} AND p.store_id = ${storeId}`;
    if (p?.archived_at) throw new AppError('conflito', 'A categoria deste produto foi arquivada. Edite o produto e escolha outra categoria.');
  }
  const r = await tx`UPDATE products SET archived_at = ${archived ? new Date() : null}, is_featured = false WHERE id = ${id} AND store_id = ${storeId} AND (archived_at IS NULL) = ${archived}`;
  if (r.count === 0) throw notFound('Produto');
  await audit(tx, { tenantId: a.tenantId, actorUserId: a.userId, action: archived ? 'cardapio.produto_arquivado' : 'cardapio.produto_restaurado', targetType: 'product', targetId: id, ip: a.ip });
}

// Adicionais ----------------------------------------------------------------------------------

export interface OptionGroupRow { id: string; name: string; min_choices: number; max_choices: number; items: { id: string; name: string; price_cents: number; is_available: boolean }[]; product_count: number }

export async function listOptionGroups(tx: Tx, storeId: string) {
  return tx<OptionGroupRow[]>`
    SELECT g.id, g.name, g.min_choices, g.max_choices,
      coalesce((SELECT json_agg(json_build_object('id', i.id, 'name', i.name, 'price_cents', i.price_cents, 'is_available', i.is_available) ORDER BY i.position)
        FROM option_items i WHERE i.group_id = g.id AND i.archived_at IS NULL), '[]') AS items,
      (SELECT count(*)::int FROM product_option_groups pg JOIN products p ON p.id = pg.product_id WHERE pg.group_id = g.id AND p.archived_at IS NULL) AS product_count
    FROM option_groups g WHERE g.store_id = ${storeId} AND g.archived_at IS NULL AND g.owner_product_id IS NULL ORDER BY g.name`;
}

/** Salva o grupo e as opções. Opção removida é arquivada (pedidos antigos guardam a cópia do nome e preço). */
export async function saveOptionGroup(tx: Tx, storeId: string, a: Actor, d: OptionGroupInput) {
  let id = d.id;
  let oldItems: { id: string; name: string; price_cents: number }[] = [];
  if (id) {
    const r = await tx`UPDATE option_groups SET name = ${d.name}, min_choices = ${d.minChoices}, max_choices = ${d.maxChoices}
      WHERE id = ${id} AND store_id = ${storeId} AND archived_at IS NULL AND owner_product_id IS NULL`;
    if (r.count === 0) throw notFound('Grupo');
    oldItems = await tx`SELECT id, name, price_cents FROM option_items WHERE group_id = ${id} AND archived_at IS NULL FOR UPDATE`;
  } else {
    const [g] = await tx`INSERT INTO option_groups (tenant_id, store_id, name, min_choices, max_choices) VALUES (${a.tenantId}, ${storeId}, ${d.name}, ${d.minChoices}, ${d.maxChoices}) RETURNING id`;
    id = g.id as string;
  }
  const kept = new Set<string>();
  const priceChanges: { opcao: string; antes: number | null; depois: number }[] = [];
  for (const [i, it] of d.items.entries()) {
    const old = it.id ? oldItems.find(o => o.id === it.id) : undefined;
    if (it.id && !old) throw new AppError('invalido', 'Opção inválida.');
    if (!old || old.price_cents !== it.priceCents) {
      if (it.priceCents > 0 || old) priceChanges.push({ opcao: it.name, antes: old?.price_cents ?? null, depois: it.priceCents });
    }
    if (old) {
      kept.add(old.id);
      await tx`UPDATE option_items SET name = ${it.name}, price_cents = ${it.priceCents}, is_available = ${it.available}, position = ${i + 1} WHERE id = ${old.id}`;
    } else {
      await tx`INSERT INTO option_items (tenant_id, store_id, group_id, name, price_cents, is_available, position) VALUES (${a.tenantId}, ${storeId}, ${id}, ${it.name}, ${it.priceCents}, ${it.available}, ${i + 1})`;
    }
  }
  const removed = oldItems.filter(o => !kept.has(o.id)).map(o => o.id);
  if (removed.length) await tx`UPDATE option_items SET archived_at = now() WHERE id = ANY(${removed}::uuid[])`;
  if (priceChanges.length) {
    if (!a.canChangePrice) throw new AppError('proibido', 'Você não tem permissão para alterar preços.');
    await audit(tx, { tenantId: a.tenantId, actorUserId: a.userId, action: 'cardapio.preco_alterado', targetType: 'option_group', targetId: id, metadata: { opcoes: priceChanges }, ip: a.ip });
  }
  await audit(tx, { tenantId: a.tenantId, actorUserId: a.userId, action: d.id ? 'cardapio.adicionais_alterados' : 'cardapio.adicionais_criados', targetType: 'option_group', targetId: id, ip: a.ip });
  return id!;
}

export async function archiveOptionGroup(tx: Tx, storeId: string, a: Actor, id: string) {
  const r = await tx`UPDATE option_groups SET archived_at = now() WHERE id = ${id} AND store_id = ${storeId} AND archived_at IS NULL AND owner_product_id IS NULL`;
  if (r.count === 0) throw notFound('Grupo');
  await tx`DELETE FROM product_option_groups WHERE group_id = ${id}`;
  await audit(tx, { tenantId: a.tenantId, actorUserId: a.userId, action: 'cardapio.adicionais_arquivados', targetType: 'option_group', targetId: id, ip: a.ip });
}

// Modelos prontos de adicionais ---------------------------------------------------------------

/** Cria um grupo de adicionais a partir de um modelo (lanchonete). O dono edita depois. */
export async function createOptionGroupFromTemplate(tx: Tx, storeId: string, a: Actor, key: OptionTemplateKey) {
  const t = OPTION_TEMPLATES[key];
  const [{ n }] = await tx`SELECT count(*)::int AS n FROM option_groups WHERE store_id = ${storeId} AND archived_at IS NULL AND owner_product_id IS NULL AND lower(name) = lower(${t.name})`;
  if (n > 0) throw new AppError('conflito', `Você já tem o grupo "${t.name}". Edite ele em vez de criar outro.`);
  return saveOptionGroup(tx, storeId, a, { name: t.name, minChoices: t.min, maxChoices: t.max, items: t.items.map(i => ({ id: undefined, name: i.name, priceCents: i.priceCents, available: true })) });
}

// Combos ----------------------------------------------------------------------------------------

export interface ComboStepRow { name: string; min: number; max: number; items: { productId: string; extraCents: number }[] }

/** Produtos que podem entrar num combo: ativos, sem tamanhos e que não são combos. */
export async function comboCandidates(tx: Tx, storeId: string) {
  return tx<{ id: string; name: string; price_cents: number; category: string; is_available: boolean }[]>`
    SELECT p.id, p.name, p.price_cents, c.name AS category, p.is_available FROM products p JOIN menu_categories c ON c.id = p.category_id
    WHERE p.store_id = ${storeId} AND p.archived_at IS NULL AND p.kind = 'produto'
      AND NOT EXISTS (SELECT 1 FROM product_sizes z WHERE z.product_id = p.id)
    ORDER BY c.position, p.position, p.created_at`;
}

export async function getCombo(tx: Tx, storeId: string, id: string) {
  const p = await getProduct(tx, storeId, id);
  if (p.kind !== 'combo') throw notFound('Combo');
  const steps = await tx<ComboStepRow[]>`
    SELECT g.name, g.min_choices AS min, g.max_choices AS max,
      coalesce((SELECT json_agg(json_build_object('productId', i.product_id, 'extraCents', i.price_cents) ORDER BY i.position)
        FROM option_items i WHERE i.group_id = g.id AND i.archived_at IS NULL AND i.product_id IS NOT NULL), '[]') AS items
    FROM product_option_groups pg JOIN option_groups g ON g.id = pg.group_id
    WHERE pg.product_id = ${id} AND g.owner_product_id = ${id} AND g.archived_at IS NULL ORDER BY pg.position`;
  const extraGroupIds = await tx`SELECT pg.group_id FROM product_option_groups pg JOIN option_groups g ON g.id = pg.group_id
    WHERE pg.product_id = ${id} AND g.owner_product_id IS NULL ORDER BY pg.position`;
  return { product: p, steps, groupIds: extraGroupIds.map(r => r.group_id as string) };
}

/**
 * Cria ou altera um combo: o produto (tipo combo, preço único) e as etapas ("Escolha o lanche"...),
 * cada uma com produtos do cardápio e o valor a mais de cada opção. Etapas antigas são arquivadas
 * (pedidos antigos guardam a cópia do nome e do preço).
 */
export async function saveCombo(tx: Tx, storeId: string, a: Actor, d: ComboInput, imageId: string | null) {
  await checkRefs(tx, storeId, { categoryId: d.categoryId, groupIds: d.groupIds }, imageId);
  const wanted = [...new Set(d.steps.flatMap(s => s.items.map(i => i.productId)))];
  const prods = await tx<{ id: string; name: string }[]>`
    SELECT id, name FROM products WHERE id = ANY(${wanted}::uuid[]) AND store_id = ${storeId} AND archived_at IS NULL AND kind = 'produto'
      AND NOT EXISTS (SELECT 1 FROM product_sizes z WHERE z.product_id = products.id)`;
  if (prods.length !== wanted.length) throw new AppError('invalido', 'Um dos produtos escolhidos não pode entrar no combo (arquivado, com tamanhos ou outro combo).');
  const nameOf = new Map(prods.map(p => [p.id, p.name]));

  const newPrice = JSON.stringify({ base: d.priceCents, de: d.compareAtCents, etapas: d.steps.map(s => s.items.map(i => [i.productId, i.extraCents])) });
  let id = d.id;
  if (id) {
    const [cur] = await tx`SELECT price_cents, compare_at_cents, kind, image_id FROM products WHERE id = ${id} AND store_id = ${storeId} AND archived_at IS NULL FOR UPDATE`;
    if (!cur || cur.kind !== 'combo') throw notFound('Combo');
    const old = await getCombo(tx, storeId, id);
    const oldPrice = JSON.stringify({ base: cur.price_cents, de: cur.compare_at_cents, etapas: old.steps.map(s => s.items.map(i => [i.productId, i.extraCents])) });
    if (oldPrice !== newPrice) {
      if (!a.canChangePrice) throw new AppError('proibido', 'Você não tem permissão para alterar preços.');
      await audit(tx, { tenantId: a.tenantId, actorUserId: a.userId, action: 'cardapio.preco_alterado', targetType: 'product', targetId: id, metadata: { antes: cur.price_cents, depois: d.priceCents }, ip: a.ip });
    }
    const image = d.removeImage ? null : imageId ?? cur.image_id;
    await tx`UPDATE products SET category_id = ${d.categoryId}, name = ${d.name}, description = ${d.description}, price_cents = ${d.priceCents},
      compare_at_cents = ${d.compareAtCents}, image_id = ${image}, is_featured = ${d.featured}, is_available = ${d.available} WHERE id = ${id}`;
    await tx`UPDATE option_groups SET archived_at = now() WHERE owner_product_id = ${id} AND archived_at IS NULL`;
    await tx`DELETE FROM product_option_groups WHERE product_id = ${id}`;
    await audit(tx, { tenantId: a.tenantId, actorUserId: a.userId, action: 'cardapio.combo_alterado', targetType: 'product', targetId: id, ip: a.ip });
  } else {
    if (!a.canChangePrice) throw new AppError('proibido', 'Você não tem permissão para definir preços.');
    const [{ n }] = await tx`SELECT count(*)::int AS n FROM products WHERE store_id = ${storeId} AND archived_at IS NULL`;
    if (n >= 1000) throw new AppError('limite', 'Limite de 1.000 produtos ativos.');
    const [p] = await tx`INSERT INTO products (tenant_id, store_id, category_id, name, description, price_cents, compare_at_cents, kind, image_id, is_featured, is_available, position)
      VALUES (${a.tenantId}, ${storeId}, ${d.categoryId}, ${d.name}, ${d.description}, ${d.priceCents}, ${d.compareAtCents}, 'combo', ${imageId}, ${d.featured}, ${d.available},
        (SELECT coalesce(max(position), 0) + 1 FROM products WHERE store_id = ${storeId} AND category_id = ${d.categoryId})) RETURNING id`;
    id = p.id as string;
    await audit(tx, { tenantId: a.tenantId, actorUserId: a.userId, action: 'cardapio.combo_criado', targetType: 'product', targetId: id, metadata: { preco: d.priceCents }, ip: a.ip });
  }
  let pos = 1;
  for (const st of d.steps) {
    const [g] = await tx`INSERT INTO option_groups (tenant_id, store_id, name, min_choices, max_choices, owner_product_id)
      VALUES (${a.tenantId}, ${storeId}, ${st.name}, ${st.min}, ${st.max}, ${id}) RETURNING id`;
    for (const [k, it] of st.items.entries())
      await tx`INSERT INTO option_items (tenant_id, store_id, group_id, name, price_cents, position, product_id)
        VALUES (${a.tenantId}, ${storeId}, ${g.id}, ${nameOf.get(it.productId)!.slice(0, 60)}, ${it.extraCents}, ${k + 1}, ${it.productId})`;
    await tx`INSERT INTO product_option_groups (tenant_id, store_id, product_id, group_id, position) VALUES (${a.tenantId}, ${storeId}, ${id}, ${g.id}, ${pos++})`;
  }
  for (const gid of [...new Set(d.groupIds)])
    await tx`INSERT INTO product_option_groups (tenant_id, store_id, product_id, group_id, position) VALUES (${a.tenantId}, ${storeId}, ${id}, ${gid}, ${pos++})`;
  return id!;
}

// Pizza ---------------------------------------------------------------------------------------

export async function setPizzaRule(tx: Tx, storeId: string, a: Actor, rule: PizzaRule) {
  await tx`UPDATE stores SET pizza_price_rule = ${rule} WHERE id = ${storeId}`;
  await audit(tx, { tenantId: a.tenantId, actorUserId: a.userId, action: 'cardapio.regra_pizza', targetType: 'store', targetId: storeId, metadata: { regra: rule }, ip: a.ip });
}

// Preços em massa ---------------------------------------------------------------------------

export interface BulkPrice { categoryId: string | null; direction: 'aumentar' | 'diminuir'; mode: 'percentual' | 'valor'; amount: number }

/** Novo preço (centavos). Percentual em centésimos de % (1000 = 10%), arredondado no centavo. Nunca abaixo de 0. */
export function adjustedPrice(cents: number, b: Omit<BulkPrice, 'categoryId'>) {
  const sign = b.direction === 'aumentar' ? 1 : -1;
  const delta = b.mode === 'percentual' ? Math.round((cents * b.amount) / 10_000) : b.amount;
  return cents + sign * delta;
}

/**
 * Reajusta o preço de todos os produtos (e tamanhos) de uma categoria, ou do cardápio todo.
 * Combos entram (têm preço próprio). Adicionais não mudam. Preço que ficaria negativo: recusa tudo.
 * Promoção ("de") que deixaria de ser maior que o novo preço é retirada. Auditado.
 */
export async function adjustPrices(tx: Tx, storeId: string, a: Actor, b: BulkPrice) {
  if (!a.canChangePrice) throw new AppError('proibido', 'Você não tem permissão para alterar preços.');
  if (b.categoryId) {
    const [c] = await tx`SELECT id FROM menu_categories WHERE id = ${b.categoryId} AND store_id = ${storeId} AND archived_at IS NULL`;
    if (!c) throw new AppError('nao_encontrado', 'Categoria não encontrada.');
  }
  const products = await tx<{ id: string; name: string; price_cents: number; compare_at_cents: number | null }[]>`
    SELECT id, name, price_cents, compare_at_cents FROM products
    WHERE store_id = ${storeId} AND archived_at IS NULL AND (${b.categoryId}::uuid IS NULL OR category_id = ${b.categoryId}) FOR UPDATE`;
  if (!products.length) throw new AppError('invalido', 'Nenhum produto nessa categoria.');
  const ids = products.map(p => p.id);
  const sizes = await tx<{ id: string; product_id: string; price_cents: number }[]>`
    SELECT id, product_id, price_cents FROM product_sizes WHERE store_id = ${storeId} AND product_id = ANY(${ids}::uuid[]) FOR UPDATE`;
  // Produto com tamanhos: o preço que vale é o de cada tamanho (o preço-base fica como está).
  const sized = new Set(sizes.map(z => z.product_id));
  const next = (p: { id: string; price_cents: number }) => sized.has(p.id) ? p.price_cents : adjustedPrice(p.price_cents, b);
  const bad = [...products.filter(p => next(p) < 0).map(p => p.name),
    ...sizes.filter(z => adjustedPrice(z.price_cents, b) < 0).map(z => products.find(p => p.id === z.product_id)!.name)];
  if (bad.length) throw new AppError('invalido', `O preço ficaria negativo em: ${[...new Set(bad)].slice(0, 5).join(', ')}. Use um valor menor.`);
  let promoOff = 0;
  for (const p of products) {
    const price = next(p);
    const keepPromo = p.compare_at_cents !== null && p.compare_at_cents > price;
    if (p.compare_at_cents !== null && !keepPromo) promoOff++;
    await tx`UPDATE products SET price_cents = ${price}, compare_at_cents = ${keepPromo ? p.compare_at_cents : null} WHERE id = ${p.id} AND store_id = ${storeId}`;
  }
  for (const z of sizes) await tx`UPDATE product_sizes SET price_cents = ${adjustedPrice(z.price_cents, b)} WHERE id = ${z.id} AND store_id = ${storeId}`;
  await audit(tx, { tenantId: a.tenantId, actorUserId: a.userId, action: 'cardapio.precos_em_massa', targetType: 'store', targetId: storeId,
    metadata: { produtos: products.length, tamanhos: sizes.length, direcao: b.direction, modo: b.mode, valor: b.amount, categoria: b.categoryId, promocoes_retiradas: promoOff }, ip: a.ip });
  return { products: products.length, sizes: sizes.length, promoOff };
}

/** Preço da pizza com vários sabores: regra única em src/lib/cart.ts (usada no celular e no servidor). */
export { pizzaPrice } from '@/lib/cart';
