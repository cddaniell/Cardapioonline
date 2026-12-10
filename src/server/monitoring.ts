import 'server-only';
import { createHash } from 'node:crypto';
import { withPlatform } from './db';

/**
 * Monitoramento de erros sem dados pessoais. Grava em `app_errors` (só a plataforma lê).
 * Nunca lança: falhar ao registrar um erro não pode derrubar a requisição.
 */
export interface ErrorContext { source: 'requisicao' | 'acao' | 'mailer' | 'tarefa'; route?: string }

/** Remove dados pessoais e segredos de um texto antes de guardar. */
export function scrub(text: string): string {
  return text
    .replace(/https?:\/\/\S+/g, '[url]')
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email]')
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, '[token]')
    .replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, '[cpf]')
    .replace(/\(?\+?\d[\d\s().-]{7,}\d/g, '[numero]')
    .replace(/(postgres(ql)?:\/\/)\S+/gi, '$1[oculto]')
    .slice(0, 500);
}

/** Rota sem identificadores: /loja/abc/123e4567-… → /loja/:slug/:id */
export function normalizeRoute(path: string | undefined): string | undefined {
  if (!path) return undefined;
  return path.split('?')[0]
    .replace(/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '/:id')
    .replace(/\/(verificar-email|redefinir-senha|acompanhar)\/[^/]+/g, '/$1/:token')
    .replace(/\/loja\/[^/]+/g, '/loja/:slug')
    .slice(0, 200);
}

function describe(err: unknown) {
  if (err instanceof Error) {
    const stack = (err.stack ?? '').split('\n').slice(1, 6).map(l => l.trim().replace(/\(?\/[^\s)]*\/(src|node_modules)\//, '($1/')).join('\n');
    return { kind: err.name || 'Error', message: scrub(err.message || ''), stack: scrub(stack).slice(0, 1500) };
  }
  return { kind: typeof err, message: scrub(String(err)), stack: null };
}

export async function recordError(err: unknown, ctx: ErrorContext): Promise<void> {
  try {
    const d = describe(err);
    const route = normalizeRoute(ctx.route);
    const fingerprint = createHash('sha256').update([ctx.source, route, d.kind, d.message].join('|')).digest('hex').slice(0, 32);
    console.error(`[erro] ${ctx.source} ${route ?? ''} ${d.kind}: ${d.message}`);
    if (!process.env.DATABASE_URL) return;
    await withPlatform(tx => tx`
      INSERT INTO app_errors (fingerprint, source, route, kind, message, stack)
      VALUES (${fingerprint}, ${ctx.source}, ${route ?? null}, ${d.kind}, ${d.message}, ${d.stack})
      ON CONFLICT (fingerprint) DO UPDATE SET occurrences = app_errors.occurrences + 1, last_seen = now(), resolved_at = NULL`);
  } catch (e) {
    console.error('[erro] falha ao registrar erro:', e instanceof Error ? e.message : e);
  }
}

export async function recentErrors(limit = 50) {
  return withPlatform(tx => tx`
    SELECT id, source, route, kind, message, stack, occurrences, first_seen, last_seen, resolved_at
    FROM app_errors ORDER BY (resolved_at IS NULL) DESC, last_seen DESC LIMIT ${limit}`);
}

export async function openErrorCount(sinceHours = 24): Promise<number> {
  const [r] = await withPlatform(tx => tx`SELECT count(*)::int AS n FROM app_errors WHERE resolved_at IS NULL AND last_seen > now() - make_interval(hours => ${sinceHours})`);
  return r.n;
}
