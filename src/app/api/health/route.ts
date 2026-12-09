import { db } from '@/server/db';

export const dynamic = 'force-dynamic';

/** Health check para o balanceador: confirma que o processo responde e o banco aceita consultas. */
export async function GET() {
  const started = Date.now();
  try {
    await db()`SELECT 1`;
    return Response.json({ status: 'ok', db: 'ok', latencyMs: Date.now() - started }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return Response.json({ status: 'degradado', db: 'erro' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
