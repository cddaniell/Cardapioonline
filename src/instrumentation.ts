// Gancho do Next.js chamado em todo erro não tratado do servidor (páginas, rotas e ações).
export async function onRequestError(err: unknown, request: { path: string; method: string }) {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { recordError } = await import('./server/monitoring');
  await recordError(err, { source: 'requisicao', route: request.path });
}
