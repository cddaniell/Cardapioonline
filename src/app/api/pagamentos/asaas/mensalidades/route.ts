import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { hashToken } from '@/server/auth/tokens';
import { platformMonthlyReady, syncMonthlyPaymentNotice } from '@/server/billing/monthly-asaas';
import { recordError } from '@/server/monitoring';

export const runtime = 'nodejs';

const events = new Set([
  'PAYMENT_CREATED', 'PAYMENT_UPDATED', 'PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED', 'PAYMENT_OVERDUE',
  'PAYMENT_DELETED', 'PAYMENT_REFUNDED', 'PAYMENT_REFUND_IN_PROGRESS', 'PAYMENT_PARTIALLY_REFUNDED',
]);

const envelope = z.object({ event: z.string().max(80) });
const payment = z.object({
  payment: z.object({
    id: z.string().regex(/^pay_[a-zA-Z0-9_-]{1,80}$/),
    subscription: z.string().regex(/^sub_[a-zA-Z0-9_-]{1,80}$/).nullish(),
  }),
});

export async function POST(request: Request) {
  const secret = process.env.ASAAS_PLATFORM_WEBHOOK_TOKEN?.trim() ?? '';
  if (secret.length < 32 || !platformMonthlyReady()) return new Response(null, { status: 404 });
  const token = request.headers.get('asaas-access-token');
  if (!token || !timingSafeEqual(hashToken(token), hashToken(secret))) return new Response(null, { status: 401 });

  if (Number(request.headers.get('content-length')) > 100_000) return new Response(null, { status: 413 });
  const raw = await request.text();
  if (raw.length > 100_000) return new Response(null, { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response(null, { status: 400 });
  }
  const parsed = envelope.safeParse(body);
  if (!parsed.success) return new Response(null, { status: 400 });
  if (!events.has(parsed.data.event)) return new Response(null, { status: 200 });
  const details = payment.safeParse(body);
  if (!details.success) return new Response(null, { status: 400 });

  try {
    const { id, subscription } = details.data.payment;
    await syncMonthlyPaymentNotice(id, subscription ?? undefined);
    return new Response(null, { status: 200 });
  } catch {
    await recordError(new Error('A conferência da parcela informada pelo Asaas falhou.'), {
      source: 'requisicao', route: '/api/pagamentos/asaas/mensalidades',
    });
    return new Response(null, { status: 503 });
  }
}
