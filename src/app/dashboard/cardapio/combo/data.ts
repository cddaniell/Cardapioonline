import 'server-only';
import { withTenant } from '@/server/db';
import { can, requirePermission } from '@/server/authz/access';
import { requireTenant } from '@/server/auth/next';
import { comboCandidates, currentStore, getCombo, listCategories, listOptionGroups } from '@/server/menu/service';
import { centsToInput } from '@/lib/money';
import type { ComboFormData } from '../combo-form';

export async function comboFormData(id?: string, categoryId?: string) {
  const { access } = await requireTenant();
  requirePermission(access, 'cardapio.editar');
  return withTenant(access.tenantId, async tx => {
    const store = await currentStore(tx);
    const [all, groups, candidates] = await Promise.all([listCategories(tx, store.id), listOptionGroups(tx, store.id), comboCandidates(tx, store.id)]);
    const categories = all.filter(c => c.kind === 'normal');
    const preferred = categories.find(c => c.id === categoryId) ?? categories.find(c => c.name.toLowerCase().includes('combo'));
    let combo: ComboFormData = { categoryId: preferred?.id, groupIds: [], steps: [] };
    if (id) {
      const c = await getCombo(tx, store.id, id);
      combo = {
        id: c.product.id, categoryId: c.product.category_id, name: c.product.name, description: c.product.description,
        price: centsToInput(c.product.price_cents), compareAt: c.product.compare_at_cents ? centsToInput(c.product.compare_at_cents) : '',
        featured: c.product.is_featured, available: c.product.is_available, imageUrl: c.product.imageUrl, groupIds: c.groupIds,
        steps: c.steps.map(s => ({ name: s.name, min: s.min, max: s.max, items: s.items.map(i => ({ productId: i.productId, extra: i.extraCents ? centsToInput(i.extraCents) : '' })) })),
      };
    }
    return { combo, categories, groups, candidates, canChangePrice: can(access, 'precos.alterar') };
  });
}
