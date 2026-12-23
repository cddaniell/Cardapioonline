import { forwardedList } from '@/lib/client-ip';

export const dynamic = 'force-dynamic';

/**
 * Sinal de vida sem tocar no banco: usado pelo serviço que mantém o site acordado
 * e pelo health check do Render. Assim o banco gratuito (Neon) pode dormir e não gasta a cota.
 * Para conferir o banco também, use /api/health.
 */
export function GET(req: Request) {
  // "saltos": quantos endereços chegam no X-Forwarded-For (sem mostrar nenhum). Serve para
  // acertar TRUSTED_PROXY_HOPS na hospedagem (ver docs/PRODUCAO.md).
  const saltos = forwardedList(req.headers.get('x-forwarded-for')).length;
  return Response.json({ status: 'ok', saltos }, { headers: { 'Cache-Control': 'no-store' } });
}
