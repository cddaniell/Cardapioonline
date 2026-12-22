// Ganchos do Next.js. O bundle Edge não carrega banco ou migrations.
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { registerNode } = await import('./instrumentation.node');
    await registerNode();
  }
}

export async function onRequestError(err: unknown, request: { path: string; method: string }) {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { recordError } = await import('./server/monitoring');
    await recordError(err, { source: 'requisicao', route: request.path });
  }
}
