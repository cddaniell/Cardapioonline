'use server';
import { headers } from 'next/headers';
import { z } from 'zod';
import { requireTenant } from '@/server/auth/next';
import { requirePermission } from '@/server/authz/access';
import { notifyUser, removeSubscription, saveSubscription } from '@/server/push/service';

type Result = { ok: true; message?: string } | { ok: false; error: string };

const subSchema = z.object({
  endpoint: z.url().max(1000),
  keys: z.object({ p256dh: z.string().min(20).max(200), auth: z.string().min(8).max(100) }),
});

async function who() {
  const { user, access } = await requireTenant();
  requirePermission(access, 'clientes.visualizar');
  if (user.support) throw new Error('suporte');
  return { tenantId: access.tenantId, userId: user.userId };
}

/** Liga os avisos neste aparelho (a inscrição vem do navegador; nada de senha ou chave da loja). */
export async function savePushAction(raw: string): Promise<Result> {
  try {
    const w = await who();
    const parsed = subSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return { ok: false, error: 'Este navegador não é compatível com os avisos.' };
    await saveSubscription(w.tenantId, w.userId, parsed.data, (await headers()).get('user-agent'));
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error && e.message !== 'suporte' && 'code' in e ? e.message : 'Não foi possível ligar os avisos agora.' };
  }
}

export async function removePushAction(endpoint: string): Promise<Result> {
  try {
    const w = await who();
    await removeSubscription(w.userId, z.string().max(1000).parse(endpoint));
    return { ok: true };
  } catch { return { ok: false, error: 'Não foi possível desligar os avisos agora.' }; }
}

export async function testPushAction(): Promise<Result> {
  try {
    const w = await who();
    const n = await notifyUser(w.tenantId, w.userId, { title: 'Avisos ligados ✅', body: 'É assim que chega quando um cliente pedir atendente no WhatsApp.', url: '/dashboard/atendimento', tag: 'teste' });
    return n ? { ok: true, message: 'Aviso de teste enviado. Deve chegar em alguns segundos.' } : { ok: false, error: 'O aviso não chegou a este aparelho. Desligue e ligue os avisos de novo.' };
  } catch { return { ok: false, error: 'Não foi possível mandar o aviso de teste agora.' }; }
}
