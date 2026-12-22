'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { runAction, type ActionState } from '@/server/action';
import { requireTenant } from '@/server/auth/next';
import { requirePermission } from '@/server/authz/access';
import { requireFeature } from '@/server/authz/entitlements';
import { withTenant } from '@/server/db';
import { writeCampaign } from '@/server/marketing/service';
import { currentStore } from '@/server/menu/service';

export async function createCampaignAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const { user, access } = await requireTenant();
    requirePermission(access, 'marketing.gerenciar');
    requireFeature(access.entitlements, 'campanhas');
    const draft = z.object({
      name: z.string().trim().min(2).max(80),
      body: z.string().trim().min(2).max(1000),
      segment: z.enum(['todos', 'novo', 'frequente', 'sumido', 'ativo']),
    }).parse(Object.fromEntries(form));
    await withTenant(access.tenantId, async tx => {
      const store = await currentStore(tx);
      await writeCampaign(tx, store.id, { tenantId: access.tenantId, userId: user.userId }, draft);
    });
    revalidatePath('/dashboard/marketing');
    return { ok: true, message: 'Rascunho salvo.' };
  });
}
