'use server';
import { after } from 'next/server';
import { drainWhatsappStore } from '@/server/whatsapp/outbox';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { withTenant } from '@/server/db';
import { runAction, type ActionState } from '@/server/action';
import { requirePermission } from '@/server/authz/access';
import { clientIp, requireTenant } from '@/server/auth/next';
import { currentStore } from '@/server/menu/service';
import * as orders from '@/server/orders/admin';
import { createTestOrder } from '@/server/orders/test-order';
import { refundPayment, settleCancelledOrder } from '@/server/payments/pix';
import { ORDER_STATUS, type OrderStatus } from '@/lib/order-status';
import { setStoreCustomerBlock } from '@/server/customers/account';

const statusSchema = z.enum(Object.keys(ORDER_STATUS) as [OrderStatus, ...OrderStatus[]]);

/** Sessão → tenant → permissão. A loja vem do tenant da sessão, nunca do navegador. */
async function ctx(permission: 'pedidos.atualizar_status' | 'pedidos.cancelar') {
  const { user, access } = await requireTenant();
  requirePermission(access, permission);
  return { tenantId: access.tenantId, userId: user.userId, ip: await clientIp() } satisfies orders.Actor;
}

const done = () => revalidatePath('/dashboard/pedidos', 'layout');

/** Avança o pedido. `seen` é a situação que a pessoa via: se mudou no meio tempo, recusa. */
export async function changeStatusAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const actor = await ctx('pedidos.atualizar_status');
    const d = z.object({ id: z.uuid(), seen: statusSchema, to: statusSchema }).parse(Object.fromEntries(form));
    const r = await withTenant(actor.tenantId, async tx => orders.changeStatus(tx, (await currentStore(tx)).id, actor, d.id, d.seen, d.to));
    if (r.notifyStore) after(() => drainWhatsappStore(actor.tenantId, r.notifyStore!));
    done();
    return { ok: true, message: `Pedido #${r.number}: ${ORDER_STATUS[r.status]}.` };
  });
}

export async function cancelOrderAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const actor = await ctx('pedidos.cancelar');
    const d = z.object({
      id: z.uuid(), seen: statusSchema,
      reason: z.string().trim().min(3, 'Escreva o motivo (o cliente vai ver).').max(200, 'Use até 200 caracteres.'),
    }).parse(Object.fromEntries(form));
    const r = await withTenant(actor.tenantId, async tx => orders.cancelOrder(tx, (await currentStore(tx)).id, actor, d.id, d.seen, d.reason));
    if (r.notifyStore) after(() => drainWhatsappStore(actor.tenantId, r.notifyStore!));
    // Pix online: pendente → cobrança apagada; pago → valor devolvido ao cliente.
    let pix: string | null = null;
    try { pix = await settleCancelledOrder(d.id); } catch { pix = 'falhou'; }
    done();
    const extra = pix === 'estornado' ? ' O Pix foi devolvido ao cliente.' : pix === 'falhou' ? ' Não foi possível devolver o Pix agora: use "Devolver Pix" no pedido.' : '';
    return { ok: true, message: `Pedido #${r.number} cancelado.${extra}` };
  });
}

/** Pedido de teste: a loja vê o painel funcionando sem precisar de um cliente. */
export async function testOrderAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const actor = await ctx('pedidos.atualizar_status');
    const r = await withTenant(actor.tenantId, async tx => createTestOrder(tx, (await currentStore(tx)).id, actor));
    revalidatePath('/dashboard', 'layout');
    return { ok: true, message: `Pedido de teste #${r.number} criado. Ele já está na lista abaixo.` };
  });
}

/** Tenta de novo devolver o Pix de um pedido cancelado (quando a devolução automática falhou). */
export async function refundPixAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const actor = await ctx('pedidos.cancelar');
    const d = z.object({ id: z.uuid() }).parse(Object.fromEntries(form));
    const own = await withTenant(actor.tenantId, async tx => (await tx`SELECT 1 FROM orders WHERE id = ${d.id} AND store_id = ${(await currentStore(tx)).id}`).length > 0);
    if (!own) return { error: 'Pedido não encontrado.' };
    await refundPayment(d.id, 'Pedido cancelado pela loja');
    done();
    return { ok: true, message: 'Pix devolvido ao cliente.' };
  });
}

/** Bloqueia (ou libera) a conta de cliente deste pedido nesta loja: ela não consegue mais pedir aqui. */
export async function customerBlockAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const actor = await ctx('pedidos.cancelar');
    const d = z.object({ id: z.uuid(), bloquear: z.enum(['1', '0']), motivo: z.string().max(300).optional() }).parse(Object.fromEntries(form));
    await withTenant(actor.tenantId, async tx => setStoreCustomerBlock(tx, { ...actor, storeId: (await currentStore(tx)).id }, d.id, d.bloquear === '1', d.motivo));
    done();
    return { ok: true, message: d.bloquear === '1' ? 'Cliente bloqueado nesta loja.' : 'Cliente liberado.' };
  });
}
