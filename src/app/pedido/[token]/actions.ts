'use server';
import { revalidatePath } from 'next/cache';
import { runAction, type ActionState } from '@/server/action';
import { optOutByOrder } from '@/server/marketing/service';
import { withPlatform } from '@/server/db';
import { AppError } from '@/server/errors';
import { rateLimit } from '@/server/ratelimit';
import { verifyTrackingToken } from '@/server/orders/token';
import { syncPayment } from '@/server/payments/pix';

/** "Já paguei": confere o Pix no Asaas. Só com o link assinado do pedido; no máximo 6 conferências por minuto. */
export async function checkPixAction(token: string): Promise<{ ok: boolean; status?: string | null; error?: string }> {
  try {
    const orderId = typeof token === 'string' ? verifyTrackingToken(token) : null;
    if (!orderId) return { ok: false, error: 'Pedido não encontrado.' };
    await withPlatform(tx => rateLimit(tx, `pix-conferir:${orderId}`, 6, 60));
    return { ok: true, status: await syncPayment(orderId) };
  } catch (err) {
    return { ok: false, error: err instanceof AppError ? err.message : 'Não deu para conferir agora. Tente de novo em instantes.' };
  }
}

export async function marketingOptOutAction(_: ActionState, form: FormData): Promise<ActionState> {
  return runAction(form, async () => {
    const token = form.get('token');
    const id = typeof token === 'string' ? verifyTrackingToken(token) : null;
    if (!id) throw new AppError('nao_encontrado', 'Pedido não encontrado.');
    await withPlatform(tx => optOutByOrder(tx, id));
    if (typeof token === 'string') revalidatePath('/pedido/' + token);
    return { ok: true, message: 'Preferência atualizada. Você não receberá novas ofertas desta loja pelo sistema.' };
  });
}
