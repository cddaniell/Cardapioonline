import { createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { recordError } from '@/server/monitoring';
import { drain, scheduleRoutines } from '@/server/central-ia/engine';

export const runtime = 'nodejs';
export const maxDuration = 300;

function authorized(header: string | null, secret: string) {
  if (!header) return false;
  const digest = (text: string) => createHash('sha256').update(text).digest();
  return timingSafeEqual(digest(header), digest('Bearer ' + secret));
}

/** Agendador externo (a cada 5 minutos). Cada chamada anda a fila por até 40 s; a próxima continua de onde parou. */
export async function POST(req: Request) {
  const secret = process.env.CENTRAL_IA_JOB_TOKEN?.trim() ?? '';
  if (secret.length < 32) return new Response(null, { status: 404 });
  if (!authorized(req.headers.get('authorization'), secret)) return new Response(null, { status: 401 });
  try {
    const created = await scheduleRoutines();
    const r = await drain();
    return NextResponse.json({ ok: true, criadas: created, etapas: r.steps }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    await recordError(error, { source: 'tarefa', route: '/api/tarefas/central-ia' });
    return NextResponse.json({ ok: false }, { status: 500, headers: { 'Cache-Control': 'no-store' } });
  }
}
