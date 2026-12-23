'use server';
import { revalidatePath } from 'next/cache';
import { withPlatform } from '@/server/db';
import { runAction, type ActionState } from '@/server/action';
import { clientIp, requirePlatformAdmin } from '@/server/auth/next';
import { saveBrand, saveCompany } from '@/server/admin/config';

export async function saveBrandAction(_: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requirePlatformAdmin(['superadmin']);
  return runAction(form, async () => {
    const ip = await clientIp();
    await withPlatform(tx => saveBrand(tx, { userId: admin.userId, ip }, Object.fromEntries(form)));
    revalidatePath('/', 'layout');
    return { ok: true, message: 'Configurações salvas.' };
  });
}

export async function saveCompanyAction(_: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requirePlatformAdmin(['superadmin']);
  return runAction(form, async () => {
    const ip = await clientIp();
    await withPlatform(tx => saveCompany(tx, { userId: admin.userId, ip }, Object.fromEntries(form)));
    revalidatePath('/', 'layout');
    return { ok: true, message: 'Dados da empresa salvos.' };
  });
}
