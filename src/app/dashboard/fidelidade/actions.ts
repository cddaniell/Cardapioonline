'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { runAction, type ActionState } from '@/server/action';
import { requireTenant } from '@/server/auth/next';
import { requirePermission } from '@/server/authz/access';
import { requireFeature } from '@/server/authz/entitlements';
import { withTenant } from '@/server/db';
import { currentStore } from '@/server/menu/service';
import { saveLoyalty } from '@/server/loyalty/service';
import { parseMoney } from '@/lib/money';

const settings = z.object({
  unit: z.string().trim().transform(value => parseMoney(value)).refine(value => value !== null && value >= 100 && value <= 100_000, 'Informe um valor entre R$ 1 e R$ 1.000.'),
  enabled: z.literal('on').optional(),
});

export async function saveLoyaltyAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const { user, access } = await requireTenant();
    requirePermission(access, 'marketing.gerenciar');
    requireFeature(access.entitlements, 'fidelidade');
    const data = settings.parse(Object.fromEntries(form));
    const slug = await withTenant(access.tenantId, async tx => {
      const store = await currentStore(tx);
      await saveLoyalty(tx, store.id, { tenantId: access.tenantId, userId: user.userId }, data.unit!, !!data.enabled);
      return store.slug;
    });
    revalidatePath('/dashboard/fidelidade');
    revalidatePath('/loja/' + slug + '/finalizar');
    return { ok: true, message: 'Regra de pontuação atualizada.' };
  });
}
