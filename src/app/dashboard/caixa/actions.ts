'use server';
import { revalidatePath } from 'next/cache';
import { withTenant } from '@/server/db';
import { runAction, type ActionState } from '@/server/action';
import { requirePermission } from '@/server/authz/access';
import { requireFeature } from '@/server/authz/entitlements';
import { clientIp, requireTenant } from '@/server/auth/next';
import { currentStore } from '@/server/menu/service';
import * as cash from '@/server/cash/service';
import { cashMovementSchema, closeCashSchema, openCashSchema } from '@/lib/cash-validation';
import { formatCents } from '@/lib/money';

/** Sessão → tenant → permissão → recurso do plano. Abrir, sangria e suprimento: `caixa.operar`. Fechar: `caixa.fechar`. */
async function ctx(p: 'caixa.operar' | 'caixa.fechar') {
  const { user, access } = await requireTenant();
  requirePermission(access, p);
  requireFeature(access.entitlements, 'pdv');
  return { tenantId: access.tenantId, userId: user.userId, ip: await clientIp() } satisfies cash.Actor;
}
const done = () => revalidatePath('/dashboard', 'layout');
type Tx = Parameters<Parameters<typeof withTenant>[1]>[0];
const inStore = <T>(a: cash.Actor, fn: (tx: Tx, storeId: string) => Promise<T>) => withTenant(a.tenantId, async tx => fn(tx, (await currentStore(tx)).id));

export async function openCashAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const a = await ctx('caixa.operar');
    const d = openCashSchema.parse(Object.fromEntries(form));
    await inStore(a, (tx, s) => cash.openSession(tx, s, a, d.opening));
    done();
    return { ok: true, message: `Caixa aberto com ${formatCents(d.opening)} de troco.` };
  });
}

export async function cashMovementAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const a = await ctx('caixa.operar');
    const d = cashMovementSchema.parse(Object.fromEntries(form));
    await inStore(a, (tx, s) => cash.addMovement(tx, s, a, d.sessionId, d.kind, d.amount, d.reason));
    done();
    return { ok: true, message: d.kind === 'sangria' ? `Sangria de ${formatCents(d.amount)} registrada.` : `Suprimento de ${formatCents(d.amount)} registrado.` };
  });
}

export async function closeCashAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const a = await ctx('caixa.fechar');
    const d = closeCashSchema.parse(Object.fromEntries(form));
    const r = await inStore(a, (tx, s) => cash.closeSession(tx, s, a, d.sessionId, d.counted, d.note));
    done();
    const diff = r.differenceCents === 0 ? 'Conferido: bateu certinho.' : `${r.differenceCents > 0 ? 'Sobra' : 'Falta'} de ${formatCents(Math.abs(r.differenceCents))}.`;
    return { ok: true, message: `Caixa fechado. Esperado ${formatCents(r.expectedCents)}, contado ${formatCents(r.countedCents)}. ${diff}` };
  });
}
