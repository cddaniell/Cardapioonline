import { createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { recordError } from '@/server/monitoring';
import { drainWhatsappOutbox } from '@/server/whatsapp/outbox';
import { chaseCustomers } from '@/server/whatsapp/service';

export const runtime = 'nodejs';

function authorized(header: string | null, secret: string) {
  if (secret.length < 32 || !header) return false;
  const digest = (text: string) => createHash('sha256').update(text).digest();
  return timingSafeEqual(digest(header), digest('Bearer ' + secret));
}

export async function POST(req: Request) {
  const secret = process.env.WHATSAPP_OUTBOX_JOB_TOKEN?.trim() ?? '';
  if (secret.length < 32) return new Response(null, { status: 404 });
  if (!authorized(req.headers.get('authorization'), secret)) return new Response(null, { status: 401 });
  try {
    await drainWhatsappOutbox();
    await chaseCustomers();
    return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    await recordError(error, { source: 'tarefa', route: '/api/tarefas/whatsapp' });
    return NextResponse.json({ ok: false }, { status: 500, headers: { 'Cache-Control': 'no-store' } });
  }
}
