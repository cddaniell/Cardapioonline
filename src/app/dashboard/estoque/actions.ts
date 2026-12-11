'use server';
import { revalidatePath } from 'next/cache';
import { withTenant } from '@/server/db';
import { runAction, type ActionState } from '@/server/action';
import { requirePermission } from '@/server/authz/access';
import { requireFeature } from '@/server/authz/entitlements';
import { clientIp, requireTenant } from '@/server/auth/next';
import { currentStore } from '@/server/menu/service';
import * as stock from '@/server/stock/service';
import { moveSchema, trackingSchema } from '@/lib/stock-validation';

/** Sessão → tenant → permissão e plano → loja. Nada disso vem do navegador. */
async function ctx() {
  const { user, access } = await requireTenant();
  requirePermission(access, 'estoque.gerenciar');
  requireFeature(access.entitlements, 'estoque');
  return { tenantId: access.tenantId, userId: user.userId, ip: await clientIp() } satisfies stock.StockActor;
}
const done = () => { revalidatePath('/dashboard/estoque'); revalidatePath('/dashboard/cardapio'); };

export async function trackingAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const a = await ctx();
    const d = trackingSchema.parse(Object.fromEntries(form));
    await withTenant(a.tenantId, async tx => stock.setTracking(tx, a, (await currentStore(tx)).id, d.productId, d));
    done();
    return { ok: true, message: d.tracked ? 'Controle de estoque salvo.' : 'Controle de estoque desligado.' };
  });
}

export async function moveAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const a = await ctx();
    const d = moveSchema.parse(Object.fromEntries(form));
    const left = await withTenant(a.tenantId, async tx => stock.manualMove(tx, a, (await currentStore(tx)).id, d.productId, d.kind, d.qty, d.note));
    done();
    return { ok: true, message: `${d.kind === 'entrada' ? 'Entrada registrada' : d.kind === 'perda' ? 'Perda registrada' : 'Contagem registrada'}. Agora: ${left}.` };
  });
}
