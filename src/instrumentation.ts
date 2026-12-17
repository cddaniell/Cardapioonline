// Ganchos do Next.js para o servidor.

/**
 * Chamado uma vez quando o servidor liga. Onde não há "comando de início" próprio (Firebase App Hosting),
 * as migrations rodam aqui, com RUN_MIGRATIONS_ON_START=1. São idempotentes e travadas no banco
 * (pg_advisory_lock), então vários servidores ligando juntos não aplicam a mesma migration duas vezes.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.RUN_MIGRATIONS_ON_START !== '1') return;
  const url = process.env.DATABASE_URL;
  if (!url) return;
  const { join } = await import('node:path');
  const { migrate } = await import('../scripts/migrate');
  await migrate(url, console.log, join(process.cwd(), 'db', 'migrations'));
}

// Chamado em todo erro não tratado do servidor (páginas, rotas e ações).
export async function onRequestError(err: unknown, request: { path: string; method: string }) {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { recordError } = await import('./server/monitoring');
  await recordError(err, { source: 'requisicao', route: request.path });
}
