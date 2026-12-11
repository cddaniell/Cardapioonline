import 'server-only';
import { withTenant } from '@/server/db';
import { can, requirePermission } from '@/server/authz/access';
import { requireTenant } from '@/server/auth/next';
import { currentStore, getProduct, listCategories, listOptionGroups } from '@/server/menu/service';
import { centsToInput } from '@/lib/money';
import type { ProductFormData } from '../ui';

export async function productFormData(id?: string, categoryId?: string) {
  const { access } = await requireTenant();
  requirePermission(access, 'cardapio.editar');
  return withTenant(access.tenantId, async tx => {
    const store = await currentStore(tx);
    const [categories, groups] = await Promise.all([listCategories(tx, store.id), listOptionGroups(tx, store.id)]);
    let isCombo = false;
    let product: ProductFormData = { sizes: [], groupIds: [], categoryId: categories.some(c => c.id === categoryId) ? categoryId : undefined };
    if (id) {
      const p = await getProduct(tx, store.id, id);
      isCombo = p.kind === 'combo';
      product = {
        id: p.id, categoryId: p.category_id, name: p.name, description: p.description, price: p.sizes.length ? '' : centsToInput(p.price_cents), compareAt: p.compare_at_cents ? centsToInput(p.compare_at_cents) : '',
        featured: p.is_featured, available: p.is_available, imageUrl: p.imageUrl,
        sizes: p.sizes.map(s => ({ id: s.id, name: s.name, price: centsToInput(s.price_cents) })), groupIds: p.group_ids,
      };
    }
    return { product, categories, groups, isCombo, canChangePrice: can(access, 'precos.alterar') };
  });
}
