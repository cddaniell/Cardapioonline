import type { Tx } from '../db';
import { AppError } from '../errors';
import { audit } from '../audit';
import { slugProblem } from '@/lib/slug';

export interface NewStoreInput { name: string; slug: string; segment: string; whatsapp: string }

/**
 * Endereço livre: nenhuma loja usa e não é endereço antigo de outra loja (que ainda redireciona).
 * `exceptStoreId`: a loja pode voltar a um endereço antigo dela mesma. Rodar em escopo de plataforma.
 */
export async function isSlugAvailable(tx: Tx, slug: string, exceptStoreId: string | null = null) {
  if (slugProblem(slug)) return false;
  const [row] = await tx`
    SELECT 1 FROM stores WHERE slug = ${slug}
    UNION ALL
    SELECT 1 FROM store_slug_history WHERE slug = ${slug} AND store_id IS DISTINCT FROM ${exceptStoreId}::uuid
    LIMIT 1`;
  return !row;
}

/**
 * Cria a conta do estabelecimento (tenant), a primeira loja, o vínculo de proprietário
 * e o registro de cobrança (perfil de taxa padrão). Executar em escopo de plataforma.
 */
export async function createTenantWithStore(tx: Tx, userId: string, input: NewStoreInput, opts: { starterMenu?: boolean } = {}) {
  const problem = slugProblem(input.slug);
  if (problem) throw new AppError('invalido', problem);
  if (!(await isSlugAvailable(tx, input.slug))) throw new AppError('conflito', 'Este endereço já está em uso. Escolha outro.');

  const [tenant] = await tx<{ id: string }[]>`
    INSERT INTO tenants(name, created_by) VALUES (${input.name}, ${userId}) RETURNING id`;
  const [store] = await tx<{ id: string }[]>`
    INSERT INTO stores(tenant_id, slug, name, segment, whatsapp)
    VALUES (${tenant.id}, ${input.slug}, ${input.name}, ${input.segment}, ${input.whatsapp}) RETURNING id`;
  const [owner] = await tx`SELECT id FROM roles WHERE tenant_id IS NULL AND key = 'proprietario'`;
  await tx`INSERT INTO tenant_memberships(tenant_id, user_id, role_id) VALUES (${tenant.id}, ${userId}, ${owner.id})`;
  // Assinatura pendente: o painel pede para escolher o plano (os 14 dias grátis começam ao assinar).
  await tx`
    INSERT INTO subscriptions(tenant_id, plan_id, status)
    SELECT ${tenant.id}, id, 'teste' FROM plans WHERE code = 'completo'`;
  if (opts.starterMenu ?? true) await seedStarterMenu(tx, tenant.id, store.id);
  await audit(tx, { tenantId: tenant.id, actorUserId: userId, action: 'tenant.criado', targetType: 'store', targetId: store.id, metadata: { slug: input.slug } });
  return { tenantId: tenant.id, storeId: store.id };
}

/**
 * Cardápio e entrega iniciais de toda loja nova, para o dono não começar do zero:
 * um lanche (Lanches), uma bebida (Bebidas), um combo com os dois (Combos), um bairro de entrega e 10 mesas.
 * São exemplos: o dono troca nome, preço e foto ou apaga. Nada disso é publicado sozinho.
 */
export const STARTER_MENU = [
  { category: 'Lanches', product: 'X-Burguer', description: 'Pão, hambúrguer de 150 g, queijo, alface e tomate.', priceCents: 2500 },
  { category: 'Bebidas', product: 'Refrigerante lata 350 ml', description: 'Gelado.', priceCents: 600 },
] as const;
export const STARTER_COMBO = {
  category: 'Combos', name: 'Combo X-Burguer', description: 'X-Burguer + refrigerante lata.', priceCents: 2990, compareAtCents: 3100,
  steps: [{ name: 'Lanche', menuIndex: 0 }, { name: 'Bebida', menuIndex: 1 }],
} as const;
export const STARTER_AREA = { name: 'Centro', feeCents: 500, etaMinutes: 40 } as const;
export const STARTER_TABLES = 10;

export async function seedStarterMenu(tx: Tx, tenantId: string, storeId: string) {
  const ids: string[] = [];
  for (const [i, m] of STARTER_MENU.entries()) {
    const [c] = await tx`INSERT INTO menu_categories (tenant_id, store_id, name, position) VALUES (${tenantId}, ${storeId}, ${m.category}, ${i + 1}) RETURNING id`;
    const [p] = await tx`INSERT INTO products (tenant_id, store_id, category_id, name, description, price_cents, position)
      VALUES (${tenantId}, ${storeId}, ${c.id}, ${m.product}, ${m.description}, ${m.priceCents}, 1) RETURNING id`;
    ids.push(p.id);
  }
  // Combo de exemplo: o X-Burguer (fixo) + a bebida, com preço "de/por".
  const [cc] = await tx`INSERT INTO menu_categories (tenant_id, store_id, name, position) VALUES (${tenantId}, ${storeId}, ${STARTER_COMBO.category}, ${STARTER_MENU.length + 1}) RETURNING id`;
  const [combo] = await tx`INSERT INTO products (tenant_id, store_id, category_id, name, description, price_cents, compare_at_cents, kind, position)
    VALUES (${tenantId}, ${storeId}, ${cc.id}, ${STARTER_COMBO.name}, ${STARTER_COMBO.description}, ${STARTER_COMBO.priceCents}, ${STARTER_COMBO.compareAtCents}, 'combo', 1) RETURNING id`;
  for (const [i, st] of STARTER_COMBO.steps.entries()) {
    const [g] = await tx`INSERT INTO option_groups (tenant_id, store_id, name, min_choices, max_choices, owner_product_id)
      VALUES (${tenantId}, ${storeId}, ${st.name}, 1, 1, ${combo.id}) RETURNING id`;
    const m = STARTER_MENU[st.menuIndex];
    await tx`INSERT INTO option_items (tenant_id, store_id, group_id, name, price_cents, position, product_id)
      VALUES (${tenantId}, ${storeId}, ${g.id}, ${m.product}, 0, 1, ${ids[st.menuIndex]})`;
    await tx`INSERT INTO product_option_groups (tenant_id, store_id, product_id, group_id, position) VALUES (${tenantId}, ${storeId}, ${combo.id}, ${g.id}, ${i + 1})`;
  }
  await tx`INSERT INTO delivery_areas (tenant_id, store_id, name, fee_cents, eta_minutes, position)
    VALUES (${tenantId}, ${storeId}, ${STARTER_AREA.name}, ${STARTER_AREA.feeCents}, ${STARTER_AREA.etaMinutes}, 1)`;
  // Mesas já configuradas (Mesa 1 a Mesa 10); o módulo de mesas começa desligado.
  await tx`INSERT INTO store_tables (tenant_id, store_id, name, position)
    SELECT ${tenantId}, ${storeId}, 'Mesa ' || g, g FROM generate_series(1, ${STARTER_TABLES}) g`;
}

/** Lojas do tenant atual. Rodar em withTenant: o RLS garante o isolamento. */
export function listStores(tx: Tx) {
  return tx<{ id: string; name: string; slug: string; segment: string; is_published: boolean; whatsapp: string | null }[]>`
    SELECT id, name, slug, segment, is_published, whatsapp FROM stores WHERE deleted_at IS NULL ORDER BY created_at`;
}

/** Somente campos públicos de uma loja publicada. Nunca expor tenant_id ou dados internos. */
export async function findPublicStore(tx: Tx, slug: string) {
  const [s] = await tx<{ name: string; slug: string; segment: string; description: string; whatsapp: string | null; city: string | null; state: string | null; primary_color: string; secondary_color: string }[]>`
    SELECT s.name, s.slug, s.segment, s.description, s.whatsapp, s.city, s.state, s.primary_color, s.secondary_color
    FROM stores s JOIN tenants t ON t.id = s.tenant_id
    WHERE s.slug = ${slug} AND s.is_published AND s.deleted_at IS NULL AND t.status = 'ativo' AND t.deleted_at IS NULL`;
  return s ?? null;
}
