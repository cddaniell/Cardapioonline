'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { withTenant } from '@/server/db';
import { runAction, type ActionState } from '@/server/action';
import { requirePermission } from '@/server/authz/access';
import { requireFeature } from '@/server/authz/entitlements';
import { clientIp, requireTenant } from '@/server/auth/next';
import { storeForOrders } from '@/server/orders/admin';
import * as fin from '@/server/finance/service';
import { expenseSchema } from '@/lib/finance-validation';
import { localDate } from '@/lib/hours';

/** Sessão → tenant → permissão → loja. Nada disso vem do navegador. */
async function ctx() {
  const { user, access } = await requireTenant();
  requirePermission(access, 'financeiro.gerenciar');
  requireFeature(access.entitlements, 'financeiro');
  return { tenantId: access.tenantId, userId: user.userId, ip: await clientIp() } satisfies fin.FinanceActor;
}
const done = () => revalidatePath('/dashboard/financeiro');

export async function saveExpenseAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const who = await ctx();
    const d = expenseSchema.parse(Object.fromEntries(form));
    await withTenant(who.tenantId, async tx => fin.saveExpense(tx, who, (await storeForOrders(tx)).id, d));
    done();
    return { ok: true, message: d.id ? 'Despesa atualizada.' : 'Despesa lançada.' };
  });
}

export async function expenseOpAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const who = await ctx();
    const { id, op } = z.object({ id: z.uuid(), op: z.enum(['pagar', 'reabrir', 'apagar']) }).parse(Object.fromEntries(form));
    await withTenant(who.tenantId, async tx => {
      const store = await storeForOrders(tx);
      if (op === 'apagar') return fin.archiveExpense(tx, who, store.id, id);
      return fin.setExpensePaid(tx, who, store.id, id, op === 'pagar' ? localDate(new Date(), store.timezone) : null);
    });
    done();
    return { ok: true, message: op === 'pagar' ? 'Marcada como paga.' : op === 'reabrir' ? 'Voltou para a pagar.' : 'Despesa apagada.' };
  });
}
