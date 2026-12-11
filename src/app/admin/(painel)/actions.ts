'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { withPlatform } from '@/server/db';
import { runAction, type ActionState } from '@/server/action';
import { clientIp, requirePlatformAdmin } from '@/server/auth/next';
import { setStoreDemo, setTenantStatus } from '@/server/admin/service';
import { endSupport, startSupport } from '@/server/admin/data';
import { redirect } from 'next/navigation';
import { requireUser } from '@/server/auth/next';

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

export async function setStoreDemoAction(_: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requirePlatformAdmin(['superadmin']);
  return runAction(form, async () => {
    const d = z.object({ storeId: z.uuid(), demo: z.enum(['0', '1']) }).parse(Object.fromEntries(form));
    const ip = await clientIp();
    await withPlatform(tx => setStoreDemo(tx, admin.userId, d.storeId, d.demo === '1', ip));
    revalidatePath('/admin/estabelecimentos');
    revalidatePath('/');
    return { message: d.demo === '1' ? 'Loja marcada como demonstração.' : 'Loja voltou a receber pedidos.' };
  });
}

/** Entrar no painel da loja como proprietário (modo suporte, 60 min, com motivo e auditoria). */
export async function startSupportAction(_: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requirePlatformAdmin(['superadmin']);
  let ok = false;
  const state = await runAction(form, async () => {
    const d = z.object({ tenantId: z.uuid(), reason: z.string().max(300).default('') }).parse(Object.fromEntries(form));
    const ip = await clientIp();
    await withPlatform(tx => startSupport(tx, { userId: admin.userId, sessionId: admin.sessionId, ip }, d.tenantId, d.reason));
    ok = true;
  });
  if (ok) redirect('/dashboard');
  return state;
}

/** Sai do modo suporte e volta para a ficha do estabelecimento. */
export async function endSupportAction(): Promise<void> {
  const user = await requireUser();
  const ip = await clientIp();
  const tenantId = await withPlatform(tx => endSupport(tx, { userId: user.userId, sessionId: user.sessionId, ip }));
  redirect(tenantId ? `/admin/estabelecimentos/${tenantId}` : '/admin');
}
