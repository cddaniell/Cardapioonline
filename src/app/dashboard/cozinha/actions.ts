'use server';
import { after } from 'next/server';
import { drainWhatsappStore } from '@/server/whatsapp/outbox';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { withTenant } from '@/server/db';
import { runAction, type ActionState } from '@/server/action';
import { can } from '@/server/authz/access';
import { requireFeature } from '@/server/authz/entitlements';
import { AppError } from '@/server/errors';
import { clientIp, requireTenant } from '@/server/auth/next';
import { currentStore } from '@/server/menu/service';
import * as orders from '@/server/orders/admin';
import { ORDER_STATUS } from '@/lib/order-status';

/** Cozinha avança o pedido (começar preparo / pronto). Quem pode: `cozinha.operar` ou `pedidos.atualizar_status`. */
export async function kitchenStepAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const { user, access } = await requireTenant();
    if (!can(access, 'cozinha.operar') && !can(access, 'pedidos.atualizar_status')) throw new AppError('proibido', 'Seu papel não permite mudar pedidos na cozinha.');
    requireFeature(access!.entitlements, 'cozinha');
    const d = z.object({ id: z.uuid(), seen: z.enum(['confirmado', 'em_preparo']) }).parse(Object.fromEntries(form));
    const a = { tenantId: access!.tenantId, userId: user.userId, ip: await clientIp() };
    const r = await withTenant(a.tenantId, async tx => orders.kitchenStep(tx, (await currentStore(tx)).id, a, d.id, d.seen));
    if (r.notifyStore) after(() => drainWhatsappStore(a.tenantId, r.notifyStore!));
    revalidatePath('/dashboard', 'layout');
    return { ok: true, message: `Pedido #${r.number}: ${ORDER_STATUS[r.status]}.` };
  });
}
