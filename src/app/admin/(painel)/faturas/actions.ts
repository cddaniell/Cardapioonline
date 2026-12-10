'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { withPlatform } from '@/server/db';
import { runAction, type ActionState } from '@/server/action';
import { clientIp, requirePlatformAdmin } from '@/server/auth/next';
import * as fees from '@/server/billing/fees';
import { formatCents } from '@/lib/money';
import { monthLabel } from '@/lib/billing';

/** Só o superadministrador fecha mês, registra pagamento e estorna. */
async function actor() {
  const admin = await requirePlatformAdmin(['superadmin']);
  return { userId: admin.userId, ip: await clientIp() };
}

const done = () => revalidatePath('/admin/faturas', 'layout');

export async function closeMonthAction(_: ActionState, form: FormData): Promise<ActionState> {
  const a = await actor();
  return runAction(form, async () => {
    const { month } = z.object({ month: z.string().regex(/^\d{4}-\d{2}-01$/, 'Escolha o mês.') }).parse(Object.fromEntries(form));
    const r = await withPlatform(tx => fees.closeMonth(tx, a, month));
    done();
    return { ok: true, message: r.created
      ? `${monthLabel(month)}: ${r.created} fatura(s) fechada(s), total ${formatCents(r.totalCents)}.${r.skipped ? ` ${r.skipped} já estava(m) fechada(s).` : ''}`
      : `${monthLabel(month)}: nada novo para fechar.${r.skipped ? ` ${r.skipped} fatura(s) já estava(m) fechada(s).` : ''}` };
  });
}

export async function markPaidAction(_: ActionState, form: FormData): Promise<ActionState> {
  const a = await actor();
  return runAction(form, async () => {
    const d = z.object({ invoiceId: z.uuid(), note: z.string().trim().max(200, 'Use até 200 caracteres.').default('') }).parse(Object.fromEntries(form));
    await withPlatform(tx => fees.markInvoicePaid(tx, a, d.invoiceId, d.note));
    done();
    return { ok: true, message: 'Pagamento registrado.' };
  });
}

export async function refundFeeAction(_: ActionState, form: FormData): Promise<ActionState> {
  const a = await actor();
  return runAction(form, async () => {
    const d = z.object({ feeId: z.uuid(), reason: z.string().trim().min(3, 'Escreva o motivo.').max(300, 'Use até 300 caracteres.') }).parse(Object.fromEntries(form));
    await withPlatform(tx => fees.refundFee(tx, a, d.feeId, d.reason));
    done();
    return { ok: true, message: 'Taxa estornada. O valor vira crédito na próxima fatura.' };
  });
}
