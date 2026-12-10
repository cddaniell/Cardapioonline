import { NextResponse } from 'next/server';
import { handleWebhook } from '@/server/payments/pix';
import { recordError } from '@/server/monitoring';

export const dynamic = 'force-dynamic';

/**
 * Aviso de pagamento do Asaas. Cada loja tem um endereço próprio (hookId) e um token próprio
 * (cabeçalho asaas-access-token, comparado com o hash guardado). O corpo só diz QUAL cobrança mudou:
 * a situação é sempre conferida na API do Asaas. Aviso repetido (mesmo id) é ignorado.
 */
export async function POST(req: Request, { params }: { params: Promise<{ hookId: string }> }) {
  const { hookId } = await params;
  const raw = await req.text();
  if (raw.length > 100_000) return NextResponse.json({ ok: false }, { status: 413 });
  let body: unknown = null;
  try { body = JSON.parse(raw); } catch { /* corpo inválido: tratado abaixo */ }
  try {
    const r = await handleWebhook(hookId, req.headers.get('asaas-access-token'), body);
    return NextResponse.json({ ok: r.status === 200, result: r.result }, { status: r.status });
  } catch (err) {
    await recordError(err, { source: 'requisicao', route: '/api/pagamentos/asaas' });
    // 500: o Asaas tenta de novo mais tarde (o aviso não foi marcado como processado).
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
