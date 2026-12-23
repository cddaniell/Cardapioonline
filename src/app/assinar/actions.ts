'use server';
import { redirect } from 'next/navigation';
import { withPlatform } from '@/server/db';
import { runAction, type ActionState } from '@/server/action';
import { clientIp, requireTenant } from '@/server/auth/next';
import { requirePermission } from '@/server/authz/access';
import { rateLimit } from '@/server/ratelimit';
import { subscribe } from '@/server/billing/subscription';

/** Confirma a assinatura: os 14 dias grátis começam agora. */
export async function subscribeAction(_: ActionState, form: FormData): Promise<ActionState> {
  const { user, access } = await requireTenant();
  let ok = false;
  const state = await runAction(form, async () => {
    requirePermission(access, 'assinatura.gerenciar');
    const ip = await clientIp();
    await withPlatform(async tx => {
      await rateLimit(tx, `assinar:${access.tenantId}`, 10, 3600);
      await subscribe(tx, {
        tenantId: access.tenantId, userId: user.userId, ip,
        planCode: String(form.get('plano') ?? ''), billingName: String(form.get('nome') ?? ''),
        billingDocument: String(form.get('documento') ?? ''), acceptedTerms: form.get('aceite') === '1',
      });
    });
    ok = true;
  });
  if (ok) redirect('/dashboard?boas-vindas=1');
  return state;
}
