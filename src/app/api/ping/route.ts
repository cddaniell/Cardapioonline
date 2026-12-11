export const dynamic = 'force-dynamic';

/**
 * Sinal de vida sem tocar no banco: usado pelo serviço que mantém o site acordado
 * e pelo health check do Render. Assim o banco gratuito (Neon) pode dormir e não gasta a cota.
 * Para conferir o banco também, use /api/health.
 */
export function GET() {
  return Response.json({ status: 'ok' }, { headers: { 'Cache-Control': 'no-store' } });
}
