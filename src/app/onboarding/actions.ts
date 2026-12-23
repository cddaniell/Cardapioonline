'use server';
import { redirect } from 'next/navigation';
import { withPlatform } from '@/server/db';
import { runAction, type ActionState } from '@/server/action';
import { rateLimit } from '@/server/ratelimit';
import { requireAcceptedUser } from '@/server/auth/next';
import { createTenantWithStore, isSlugAvailable } from '@/server/tenants/service';
import { storeSchema } from '@/lib/validation';
import { slugProblem } from '@/lib/slug';
import { isPlanCode } from '@/lib/monthly-pricing';

export async function createStoreAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireAcceptedUser();
  let ok = false;
  const state = await runAction(form, async () => {
    const data = storeSchema.parse(Object.fromEntries(form));
    const { tenantId } = await withPlatform(async tx => {
      await rateLimit(tx, `nova-loja:${user.userId}`, 5, 3600);
      return createTenantWithStore(tx, user.userId, data);
    });
    await withPlatform(tx => tx`UPDATE sessions SET active_tenant_id = ${tenantId} WHERE id = ${user.sessionId}`);
    ok = true;
  });
  if (ok) {
    const plano = String(form.get('plano') ?? '');
    redirect(isPlanCode(plano) ? `/assinar?plano=${plano}` : '/assinar');
  }
  return state;
}

/** Consulta de disponibilidade do endereço durante a digitação. */
export async function checkSlugAction(slug: string): Promise<{ ok: boolean; message: string }> {
  await requireAcceptedUser();
  const problem = slugProblem(slug);
  if (problem) return { ok: false, message: problem };
  const free = await withPlatform(tx => isSlugAvailable(tx, slug));
  return free ? { ok: true, message: 'Endereço disponível.' } : { ok: false, message: 'Este endereço já está em uso.' };
}
