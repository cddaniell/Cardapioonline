'use server';
import { z, ZodError } from 'zod';
import { alertNewOrder } from '@/server/push/service';
import { withPlatform } from '@/server/db';
import { AppError } from '@/server/errors';
import { clientIp } from '@/server/auth/next';
import { recordError } from '@/server/monitoring';
import { placeOrder } from '@/server/orders/checkout';
import { startCharge } from '@/server/payments/pix';
import { checkoutSchema } from '@/lib/order-validation';
import { fieldErrors } from '@/lib/validation';
import { couponCode } from '@/lib/coupon';
import { couponDiscount } from '@/server/marketing/coupons';
import { rateLimit } from '@/server/ratelimit';
import { loadStorefrontWithIds } from '@/server/storefront/service';
import { SLUG_PATTERN } from '@/lib/slug';
import { currentCustomer } from '@/server/customers/next';
import { needsCustomerTerms } from '@/server/customers/account';

export type CheckoutState = { ok: true; token: string; number: number } | { ok: false; error: string; fields?: Record<string, string>; refresh?: boolean };

/** Recebe o pedido da vitrine. Nada do que vem do navegador é usado como preço: tudo é recalculado em placeOrder. */
export async function placeOrderAction(slug: string, payload: unknown): Promise<CheckoutState> {
  try {
    if (typeof slug !== 'string' || !SLUG_PATTERN.test(slug)) throw new AppError('nao_encontrado', 'Loja não encontrada.');
    // Pedido pela vitrine só com conta de cliente e termos aceitos (conferido de novo dentro da gravação).
    const customer = await currentCustomer();
    if (!customer) return { ok: false, error: 'Entre na sua conta de cliente para fazer o pedido. Atualize a página.', refresh: true };
    if (needsCustomerTerms(customer.termsVersion)) return { ok: false, error: 'Atualizamos os termos do cliente. Atualize a página e aceite para continuar.', refresh: true };
    const d = checkoutSchema.parse(payload);
    const ip = await clientIp();
    const r = await withPlatform(tx => placeOrder(tx, slug, d, { ip, customerAccountId: customer.accountId }));
    // Pix online: cria a cobrança no Asaas depois de o pedido estar gravado (repetir o envio não duplica).
    if (r.pixOnline && r.pixStatus === 'criando') await startCharge(r.orderId, d.cpf);
    if (!r.pixOnline && r.created) await alertNewOrder(r.tenantId, { number: r.number, totalCents: r.totalCents });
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

export async function quoteCouponAction(slug: string, code: string, subtotal: number): Promise<{ ok: true; code: string; discount: number } | { ok: false; error: string }> {
  const parsed = z.object({ slug: z.string().regex(SLUG_PATTERN), code: couponCode, subtotal: z.number().int().positive().max(2147483647) }).safeParse({ slug, code, subtotal });
  if (!parsed.success) return { ok: false, error: 'Confira o código e os itens do carrinho.' };
  const ip = await clientIp();
  try {
    const now = new Date();
    // A tentativa conta mesmo se o código for inválido. O checkout revalida e trava o cupom.
    await withPlatform(tx => rateLimit(tx, `cupom:${parsed.data.slug}:${ip ?? 'sem-ip'}`, 20, 600));
    return await withPlatform(async tx => {
      const store = await loadStorefrontWithIds(tx, parsed.data.slug, null, now);
      if (!store || store.store.demo) throw new AppError('nao_encontrado', 'Loja indisponível.');
      const coupon = await couponDiscount(tx, store.storeId, parsed.data.code, parsed.data.subtotal, now);
      return { ok: true, code: parsed.data.code, discount: coupon.discountCents };
    });
  } catch (err) {
    return { ok: false, error: err instanceof AppError ? err.message : 'Não foi possível conferir o cupom.' };
  }
}
