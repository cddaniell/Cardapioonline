'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { withPlatform } from '@/server/db';
import { runAction, type ActionState } from '@/server/action';
import { clientIp, requirePlatformAdmin } from '@/server/auth/next';
import { setCourtesy } from '@/server/billing/subscription';

/** Liga ou desliga a cortesia (isento da mensalidade). Só o superadministrador. */
export async function courtesyAction(_: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requirePlatformAdmin(['superadmin']);
  const ip = await clientIp();
  return runAction(form, async () => {
    const d = z.object({ tenantId: z.uuid(), on: z.enum(['1', '0']) }).parse(Object.fromEntries(form));
    await withPlatform(tx => setCourtesy(tx, { userId: admin.userId, ip }, d.tenantId, d.on === '1'));
    revalidatePath('/admin/estabelecimentos', 'layout');
    return { ok: true, message: d.on === '1' ? 'Cortesia ligada: a loja não paga mensalidade.' : 'Cortesia desligada.' };
  });
}
