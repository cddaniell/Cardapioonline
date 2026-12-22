import { after, NextResponse } from 'next/server';
import { handleWebhook, verifyWebhook } from '@/server/whatsapp/service';
import { recordError } from '@/server/monitoring';

export const dynamic = 'force-dynamic';

/** A Meta confirma o endereço: devolve o hub.challenge se o token de verificação da loja bater. */
export async function GET(req: Request, { params }: { params: Promise<{ hookId: string }> }) {
  const { hookId } = await params;
  const q = new URL(req.url).searchParams;
  const challenge = await verifyWebhook(hookId, q.get('hub.mode'), q.get('hub.verify_token'), q.get('hub.challenge'));
  return challenge ? new Response(challenge, { status: 200, headers: { 'Content-Type': 'text/plain' } }) : new Response('proibido', { status: 403 });
}

/** Mensagem nova de cliente. Assinatura conferida com a chave secreta do app da loja. */
export async function POST(req: Request, { params }: { params: Promise<{ hookId: string }> }) {
  const { hookId } = await params;
  const raw = await req.text();
  if (raw.length > 300_000) return NextResponse.json({ ok: false }, { status: 413 });
  try {
    const defer = process.env.WHATSAPP_OUTBOX_DEFER === '1'
      ? (deliver: () => Promise<void>) => after(async () => {
          try {
            await deliver();
          } catch (err) {
            await recordError(err, { source: 'tarefa', route: '/whatsapp/fila' });
          }
        })
      : undefined;
    const r = await handleWebhook(hookId, req.headers.get('x-hub-signature-256'), raw, new Date(), defer);
    return NextResponse.json({ ok: r.status === 200, result: r.result }, { status: r.status });
  } catch (err) {
    await recordError(err, { source: 'requisicao', route: '/api/whatsapp' });
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
