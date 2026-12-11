'use server';
import { revalidatePath } from 'next/cache';
import { ZodError } from 'zod';
import { withTenant } from '@/server/db';
import { AppError } from '@/server/errors';
import { recordError } from '@/server/monitoring';
import { requirePermission } from '@/server/authz/access';
import { clientIp, requireTenant } from '@/server/auth/next';
import { currentStore } from '@/server/menu/service';
import { createCounterSale } from '@/server/pos/service';
import { counterSaleSchema } from '@/lib/pos-validation';
import { fieldErrors } from '@/lib/validation';

export type PosState = { ok: true; number: number; totalCents: number } | { ok: false; error: string; refresh?: boolean };

/** Registra a venda do balcão. Preços recalculados no servidor; a loja vem da sessão. */
export async function counterSaleAction(payload: unknown): Promise<PosState> {
  try {
    const { user, access } = await requireTenant();
    requirePermission(access, 'pedidos.criar');
    const d = counterSaleSchema.parse(payload);
    const a = { tenantId: access.tenantId, userId: user.userId, ip: await clientIp() };
    const r = await withTenant(a.tenantId, async tx => createCounterSale(tx, (await currentStore(tx)).id, a, d));
    revalidatePath('/dashboard', 'layout');
    return { ok: true, number: r.number, totalCents: r.totalCents ?? d.expectedTotalCents };
  } catch (err) {
    if (err instanceof ZodError) return { ok: false, error: Object.values(fieldErrors(err))[0] ?? 'Revise a venda.' };
    if (err instanceof AppError) return { ok: false, error: err.message, refresh: err.code === 'conflito' };
    await recordError(err, { source: 'acao', route: '/dashboard/pdv' });
    return { ok: false, error: 'Não foi possível registrar a venda. Tente de novo.' };
  }
}
