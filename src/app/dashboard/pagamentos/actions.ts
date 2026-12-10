'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { withTenant } from '@/server/db';
import { runAction, type ActionState } from '@/server/action';
import { requirePermission } from '@/server/authz/access';
import { clientIp, requireTenant } from '@/server/auth/next';
import { currentStore } from '@/server/menu/service';
import { appUrl } from '@/server/mailer';
import { connectAccount, disconnectAccount, setPixEnabled } from '@/server/payments/pix';

async function ctx() {
  const { user, access } = await requireTenant();
  requirePermission(access, 'integracoes.gerenciar');
  return { tenantId: access.tenantId, userId: user.userId, ip: await clientIp() };
}

/** Conecta a conta Asaas da loja. A chave vai direto para o banco, criptografada; nunca volta para a tela. */
export async function connectAsaasAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const w = await ctx();
    const d = z.object({
      apiKey: z.string().trim().min(20, 'Cole a chave de API completa do Asaas.').max(300),
      email: z.email('Informe um e-mail válido para avisos do Asaas.').max(200),
    }).parse(Object.fromEntries(form));
    const storeId = await withTenant(w.tenantId, async tx => (await currentStore(tx)).id);
    await connectAccount(w, storeId, d, appUrl());
    revalidatePath('/dashboard', 'layout');
    return { ok: true, message: 'Conta Asaas conectada. O Pix online já aparece no seu cardápio.' };
  });
}

export async function togglePixAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const w = await ctx();
    const enabled = z.enum(['0', '1']).parse(form.get('enabled')) === '1';
    await withTenant(w.tenantId, async tx => setPixEnabled(tx, (await currentStore(tx)).id, w, enabled));
    revalidatePath('/dashboard', 'layout');
    return { ok: true, message: enabled ? 'Pix online ligado.' : 'Pix online desligado. Os clientes ainda podem escolher Pix na entrega.' };
  });
}

export async function disconnectAsaasAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const w = await ctx();
    await withTenant(w.tenantId, async tx => disconnectAccount(tx, (await currentStore(tx)).id, w));
    revalidatePath('/dashboard', 'layout');
    return { ok: true, message: 'Conta desconectada.' };
  });
}
