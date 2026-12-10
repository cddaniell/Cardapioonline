'use server';
import { ZodError } from 'zod';
import { withPlatform } from '@/server/db';
import { AppError } from '@/server/errors';
import { clientIp } from '@/server/auth/next';
import { recordError } from '@/server/monitoring';
import { placeOrder } from '@/server/orders/checkout';
import { startCharge } from '@/server/payments/pix';
import { checkoutSchema } from '@/lib/order-validation';
import { fieldErrors } from '@/lib/validation';
import { SLUG_PATTERN } from '@/lib/slug';

export type CheckoutState = { ok: true; token: string; number: number } | { ok: false; error: string; fields?: Record<string, string>; refresh?: boolean };

/** Recebe o pedido da vitrine. Nada do que vem do navegador é usado como preço: tudo é recalculado em placeOrder. */
export async function placeOrderAction(slug: string, payload: unknown): Promise<CheckoutState> {
  try {
    if (typeof slug !== 'string' || !SLUG_PATTERN.test(slug)) throw new AppError('nao_encontrado', 'Loja não encontrada.');
    const d = checkoutSchema.parse(payload);
    const ip = await clientIp();
    const r = await withPlatform(tx => placeOrder(tx, slug, d, { ip }));
    // Pix online: cria a cobrança no Asaas depois de o pedido estar gravado (repetir o envio não duplica).
    if (r.pixOnline && r.pixStatus === 'criando') await startCharge(r.orderId, d.cpf);
    if (r.pixOnline && r.pixStatus === 'falhou') return { ok: false, error: 'Não foi possível gerar o Pix deste pedido. Atualize a página e tente de novo, ou escolha pagar na entrega.', refresh: true };
    return { ok: true, token: r.token, number: r.number };
  } catch (err) {
    if (err instanceof ZodError) {
      const fields = fieldErrors(err);
      return { ok: false, error: Object.values(fields)[0] ?? 'Revise os dados do pedido.', fields };
    }
    if (err instanceof AppError) return { ok: false, error: err.message, refresh: err.code === 'conflito' };
    await recordError(err, { source: 'acao', route: '/loja/[slug]/finalizar' });
    return { ok: false, error: 'Não foi possível enviar o pedido. Tente de novo em instantes.' };
  }
}
