import type { Tx } from '../db';
import { AppError } from '../errors';
import { audit } from '../audit';
import { slugProblem } from '@/lib/slug';
import type { Who } from './settings';

/** Trocas de link permitidas por loja em 30 dias (cada troca quebra o costume do cliente). */
export const SLUG_CHANGES_PER_MONTH = 3;

/**
 * Troca o link do cardápio. O antigo vai para o histórico e passa a redirecionar para o novo.
 * Rodar em escopo de tenant. A disponibilidade entre lojas é conferida antes, em escopo de
 * plataforma (`isSlugAvailable`), e as chaves únicas do banco seguram a corrida.
 */
export async function changeStoreSlug(tx: Tx, storeId: string, w: Who, slug: string) {
  const problem = slugProblem(slug);
  if (problem) throw new AppError('invalido', problem);
  const [store] = await tx`SELECT slug FROM stores WHERE id = ${storeId} AND deleted_at IS NULL FOR UPDATE`;
  if (!store) throw new AppError('nao_encontrado', 'Loja não encontrada.');
  if (store.slug === slug) throw new AppError('invalido', 'Este já é o link do seu cardápio.');
  const [{ n }] = await tx`SELECT count(*)::int AS n FROM store_slug_history WHERE store_id = ${storeId} AND created_at > now() - interval '30 days'`;
  if (n >= SLUG_CHANGES_PER_MONTH) throw new AppError('limite', `O link pode ser trocado até ${SLUG_CHANGES_PER_MONTH} vezes em 30 dias. Tente mais tarde.`);
  try {
    await tx.savepoint(async sp => {
      // Voltar a um endereço antigo da própria loja: ele sai do histórico.
      await sp`DELETE FROM store_slug_history WHERE slug = ${slug} AND store_id = ${storeId}`;
      await sp`INSERT INTO store_slug_history (slug, tenant_id, store_id, changed_by) VALUES (${store.slug}, ${w.tenantId}, ${storeId}, ${w.userId})
               ON CONFLICT (slug) DO UPDATE SET created_at = now(), changed_by = EXCLUDED.changed_by WHERE store_slug_history.store_id = EXCLUDED.store_id`;
      await sp`UPDATE stores SET slug = ${slug} WHERE id = ${storeId}`;
    });
  } catch (e) {
    if ((e as { code?: string }).code === '23505') throw new AppError('conflito', 'Este link já está em uso. Escolha outro.');
    throw e;
  }
  await audit(tx, { tenantId: w.tenantId, actorUserId: w.userId, action: 'loja.link_alterado', targetType: 'store', targetId: storeId, metadata: { de: store.slug, para: slug }, ip: w.ip });
  return slug;
}

/** Link antigo → link atual (só de loja ativa). Escopo de plataforma. */
export async function currentSlugFor(tx: Tx, oldSlug: string): Promise<string | null> {
  const [row] = await tx`
    SELECT s.slug FROM store_slug_history h JOIN stores s ON s.id = h.store_id
    WHERE h.slug = ${oldSlug} AND s.deleted_at IS NULL`;
  return (row?.slug as string | undefined) ?? null;
}
