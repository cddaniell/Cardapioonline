'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requirePlatformAdmin } from '@/server/auth/next';
import { runAction, type ActionState } from '@/server/action';
import { refreshMonthly, startMonthly } from '@/server/billing/monthly-asaas';

export async function monthlySubscriptionAction(_: ActionState, form: FormData): Promise<ActionState> {
  const actor = await requirePlatformAdmin(['superadmin']);
  return runAction(form, async () => {
    const data = z.discriminatedUnion('action', [
      z.object({ action: z.literal('create'), tenantId: z.uuid(), planCode: z.string(),
        customerId: z.string().trim().regex(/^cus_[a-zA-Z0-9_-]{1,60}$/, 'Informe o ID do cliente no Asaas da plataforma.'),
        dueDate: z.iso.date(), agreement: z.literal('on', 'Confirme o aceite do cliente.') }),
      z.object({ action: z.literal('check'), tenantId: z.uuid() }),
    ]).parse(Object.fromEntries(form));
    const status = data.action === 'create'
      ? await startMonthly({ ...data, actorUserId: actor.userId })
      : await refreshMonthly(data.tenantId, actor.userId);
    revalidatePath('/admin/estabelecimentos/' + data.tenantId);
    revalidatePath('/dashboard/cobranca');
    if (!status) return { message: 'O Asaas ainda não retornou uma assinatura única para esta solicitação. Confira diretamente na conta da plataforma.' };
    if (status === 'divergente') return { error: 'Os dados retornados pelo Asaas divergem da solicitação. Confira a assinatura no Asaas.' };
    return { ok: true, message: status === 'ativa' ? 'Assinatura ativa confirmada pelo Asaas.' : 'A assinatura está inativa no Asaas.' };
  });
}
