'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z, ZodError } from 'zod';
import { withTenant } from '@/server/db';
import { AppError } from '@/server/errors';
import { recordError } from '@/server/monitoring';
import { runAction, type ActionState } from '@/server/action';
import { requirePermission } from '@/server/authz/access';
import { clientIp, requireTenant } from '@/server/auth/next';
import { currentStore } from '@/server/menu/service';
import * as pos from '@/server/pos/service';
import { addToTabSchema, closeTabSchema, tablesSchema } from '@/lib/pos-validation';
import { fieldErrors } from '@/lib/validation';
import { formatCents } from '@/lib/money';

type Perm = 'mesas.operar' | 'loja.configurar' | 'pedidos.cancelar';
async function ctx(p: Perm) {
  const { user, access } = await requireTenant();
  requirePermission(access, p);
  return { tenantId: access.tenantId, userId: user.userId, ip: await clientIp() } satisfies pos.Actor;
}
const inStore = <T>(a: pos.Actor, fn: (tx: Parameters<Parameters<typeof withTenant>[1]>[0], storeId: string) => Promise<T>) =>
  withTenant(a.tenantId, async tx => fn(tx, (await currentStore(tx)).id));
const done = () => revalidatePath('/dashboard', 'layout');

export async function toggleTablesAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const a = await ctx('loja.configurar');
    const on = form.get('on') === '1';
    await inStore(a, (tx, s) => pos.setTablesEnabled(tx, s, a, on));
    done();
    return { ok: true, message: on ? 'Mesas e comandas ligadas.' : 'Mesas e comandas desligadas.' };
  });
}

export async function saveTablesAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const a = await ctx('loja.configurar');
    let list;
    try { list = tablesSchema.parse(JSON.parse(String(form.get('tables') ?? '[]'))); }
    catch (e) { if (e instanceof ZodError) throw new AppError('invalido', e.issues[0]?.message ?? 'Revise as mesas.'); throw new AppError('invalido', 'Revise as mesas.'); }
    await inStore(a, (tx, s) => pos.saveTables(tx, s, a, list));
    done();
    return { ok: true, message: 'Mesas salvas.' };
  });
}

export async function openTabAction(_: ActionState, form: FormData): Promise<ActionState> {
  let id = '';
  const r = await runAction(form, async () => {
    const a = await ctx('mesas.operar');
    const d = z.object({ tableId: z.uuid(), label: z.string().max(80).optional().default('') }).parse(Object.fromEntries(form));
    id = (await inStore(a, (tx, s) => pos.openTab(tx, s, a, d.tableId, d.label))).orderId;
    done();
  });
  if (id) redirect(`/dashboard/mesas/${id}`);
  return r;
}

export type TabState = { ok: true; message: string } | { ok: false; error: string; refresh?: boolean };

/** Lança itens na comanda (chamada pelo montador de itens, com objeto). */
export async function addToTabAction(payload: unknown): Promise<TabState> {
  try {
    const a = await ctx('mesas.operar');
    const d = addToTabSchema.parse(payload);
    const r = await inStore(a, (tx, s) => pos.addToTab(tx, s, a, d.orderId, d.items));
    done();
    return { ok: true, message: `Lançado na comanda: ${formatCents(r.addedCents)}.` };
  } catch (err) {
    if (err instanceof ZodError) return { ok: false, error: Object.values(fieldErrors(err))[0] ?? 'Revise os itens.' };
    if (err instanceof AppError) return { ok: false, error: err.message, refresh: err.code === 'conflito' };
    await recordError(err, { source: 'acao', route: '/dashboard/mesas' });
    return { ok: false, error: 'Não foi possível lançar os itens. Tente de novo.' };
  }
}

export async function removeTabItemAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const a = await ctx('mesas.operar');
    const d = z.object({ orderId: z.uuid(), itemId: z.uuid() }).parse(Object.fromEntries(form));
    await inStore(a, (tx, s) => pos.removeTabItem(tx, s, a, d.orderId, d.itemId));
    done();
    return { ok: true, message: 'Item retirado da comanda.' };
  });
}

export async function closeTabAction(_: ActionState, form: FormData): Promise<ActionState> {
  let ok = false;
  const r = await runAction(form, async () => {
    const a = await ctx('mesas.operar');
    const d = closeTabSchema.parse(Object.fromEntries(form));
    await inStore(a, (tx, s) => pos.closeTab(tx, s, a, d.orderId, d.payment, d.changeFor));
    done();
    ok = true;
  });
  if (ok) redirect('/dashboard/mesas?fechada=1');
  return r;
}

export async function cancelTabAction(_: ActionState, form: FormData): Promise<ActionState> {
  let ok = false;
  const r = await runAction(form, async () => {
    const a = await ctx('pedidos.cancelar');
    const d = z.object({ orderId: z.uuid(), reason: z.string().trim().min(3, 'Diga o motivo.').max(200) }).parse(Object.fromEntries(form));
    await inStore(a, (tx, s) => pos.cancelTab(tx, s, a, d.orderId, d.reason));
    done();
    ok = true;
  });
  if (ok) redirect('/dashboard/mesas');
  return r;
}
