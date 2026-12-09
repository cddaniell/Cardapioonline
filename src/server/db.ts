import 'server-only';
import postgres from 'postgres';

export type Tx = postgres.TransactionSql;

const globalForDb = globalThis as unknown as { sql?: postgres.Sql };

function connect() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL não configurada.');
  return postgres(url, { max: Number(process.env.DB_POOL_MAX ?? 10), idle_timeout: 20, onnotice: () => {} });
}

export function db(): postgres.Sql {
  return (globalForDb.sql ??= connect());
}

/**
 * Executa em transação com escopo de um tenant. O RLS do PostgreSQL só mostra
 * linhas desse tenant, como segunda barreira além das checagens de permissão.
 * O tenantId deve vir de `requireTenant` (sessão + vínculo), nunca do navegador.
 */
export function withTenant<T>(tenantId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db().begin(async tx => {
    await tx`SELECT set_config('app.scope', 'tenant', true), set_config('app.tenant_id', ${tenantId}, true)`;
    return fn(tx);
  }) as Promise<T>;
}

/** Escopo de plataforma: autenticação, superadministrador e leitura pública controlada. */
export function withPlatform<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db().begin(async tx => {
    await tx`SELECT set_config('app.scope', 'platform', true)`;
    return fn(tx);
  }) as Promise<T>;
}
