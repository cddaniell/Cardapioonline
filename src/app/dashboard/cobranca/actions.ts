'use server';
import { redirect } from 'next/navigation';
import { withPlatform } from '@/server/db';
import { runAction, type ActionState } from '@/server/action';
import { clientIp, requireTenant } from '@/server/auth/next';
import { requirePermission } from '@/server/authz/access';
import { AppError } from '@/server/errors';
import { cancelSubscription } from '@/server/billing/subscription';

/** Cancela a assinatura. O cardápio sai do ar e o painel volta a pedir um plano. */
export async function cancelSubscriptionAction(_: ActionState, form: FormData): Promise<ActionState> {
  const { user, access } = await requireTenant();
  let ok = false;
  const state = await runAction(form, async () => {
    requirePermission(access, 'assinatura.gerenciar');
    if (form.get('confirmar') !== 'CANCELAR') throw new AppError('invalido', 'Para cancelar, digite CANCELAR no campo de confirmação.');
    const ip = await clientIp();
    await withPlatform(tx => cancelSubscription(tx, { tenantId: access.tenantId, userId: user.userId, ip }));
    ok = true;
  });
  if (ok) redirect('/assinar');
  return state;
}
