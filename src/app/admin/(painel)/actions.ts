'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { withPlatform } from '@/server/db';
import { runAction, type ActionState } from '@/server/action';
import { clientIp, requirePlatformAdmin } from '@/server/auth/next';
import { setTenantStatus } from '@/server/admin/service';

export async function setTenantStatusAction(_: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requirePlatformAdmin(['superadmin']);
  return runAction(form, async () => {
    const d = z.object({ tenantId: z.uuid(), status: z.enum(['ativo', 'suspenso']), reason: z.string().max(500).default('') }).parse(Object.fromEntries(form));
    const ip = await clientIp();
    await withPlatform(tx => setTenantStatus(tx, admin.userId, d.tenantId, d.status, d.reason, ip));
    revalidatePath('/admin/estabelecimentos');
    return { message: d.status === 'suspenso' ? 'Estabelecimento suspenso.' : 'Estabelecimento reativado.' };
  });
}
