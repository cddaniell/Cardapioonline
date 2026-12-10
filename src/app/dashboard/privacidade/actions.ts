'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { withTenant } from '@/server/db';
import { runAction, type ActionState } from '@/server/action';
import { AppError } from '@/server/errors';
import { requirePermission } from '@/server/authz/access';
import { clientIp, requireTenant } from '@/server/auth/next';
import { currentStore } from '@/server/menu/service';
import { refusePrivacyRequest, resolvePrivacyRequest } from '@/server/privacy/requests';

async function ctx() {
  const { user, access } = await requireTenant();
  requirePermission(access, 'loja.configurar');
  return { tenantId: access.tenantId, userId: user.userId, ip: await clientIp() };
}

/** Atende: acesso (dados enviados ao cliente) ou exclusão (anonimiza os pedidos daquele telefone). */
export async function resolvePrivacyAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const w = await ctx();
    const d = z.object({ id: z.uuid(), note: z.string().trim().max(500).default(''), confirmed: z.literal('1').optional() }).parse(Object.fromEntries(form));
    if (!d.confirmed) throw new AppError('invalido', 'Marque que você confirmou com a pessoa pelo WhatsApp.');
    const r = await withTenant(w.tenantId, async tx => resolvePrivacyRequest(tx, (await currentStore(tx)).id, w, d.id, d.note));
    revalidatePath('/dashboard', 'layout');
    return { ok: true, message: r.kind === 'exclusao' ? `Dados apagados de ${r.affected} ${r.affected === 1 ? 'pedido' : 'pedidos'}.` : 'Solicitação marcada como atendida.' };
  });
}

export async function refusePrivacyAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const w = await ctx();
    const d = z.object({ id: z.uuid(), reason: z.string().trim().min(5, 'Explique o motivo da recusa.').max(500) }).parse(Object.fromEntries(form));
    await withTenant(w.tenantId, async tx => refusePrivacyRequest(tx, (await currentStore(tx)).id, w, d.id, d.reason));
    revalidatePath('/dashboard', 'layout');
    return { ok: true, message: 'Solicitação recusada.' };
  });
}
