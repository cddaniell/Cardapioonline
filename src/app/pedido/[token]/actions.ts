'use server';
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
