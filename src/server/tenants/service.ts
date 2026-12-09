import type { Tx } from '../db';
import { AppError } from '../errors';
import { audit } from '../audit';
import { slugProblem } from '@/lib/slug';

export interface NewStoreInput { name: string; slug: string; segment: string; whatsapp: string }

export async function isSlugAvailable(tx: Tx, slug: string) {
  if (slugProblem(slug)) return false;
  const [row] = await tx`SELECT 1 FROM stores WHERE slug = ${slug}`;
  return !row;
}

/**
 * Cria a conta do estabelecimento (tenant), a primeira loja, o vínculo de proprietário
 * e o registro de cobrança (perfil de taxa padrão). Executar em escopo de plataforma.
 */
export async function createTenantWithStore(tx: Tx, userId: string, input: NewStoreInput) {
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
  await tx`
    INSERT INTO subscriptions(tenant_id, plan_id, status)
    SELECT ${tenant.id}, id, 'ativa' FROM plans WHERE code = 'completo'`;
  await audit(tx, { tenantId: tenant.id, actorUserId: userId, action: 'tenant.criado', targetType: 'store', targetId: store.id, metadata: { slug: input.slug } });
  return { tenantId: tenant.id, storeId: store.id };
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
