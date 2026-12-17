// Aplica migrations versionadas de db/migrations em ordem, cada uma em sua transação.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import postgres from 'postgres';

export async function migrate(url: string, log = console.log, dir = join(import.meta.dirname, '..', 'db', 'migrations')) {
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    await sql`SELECT pg_advisory_lock(727001)`;
    await sql`CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`;
    const done = new Set((await sql`SELECT name FROM schema_migrations`).map(r => r.name as string));
    for (const file of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) {
      if (done.has(file)) continue;
      await sql.begin(async tx => {
        await tx`SELECT set_config('app.scope', 'platform', true)`;
        await tx.unsafe(readFileSync(join(dir, file), 'utf8'));
        await tx`INSERT INTO schema_migrations(name) VALUES (${file})`;
      });
      log(`migration aplicada: ${file}`);
    }
  } finally {
    await sql`SELECT pg_advisory_unlock(727001)`.catch(() => {});
    await sql.end();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  // Site antigo que só redireciona para o endereço novo (ver src/proxy.ts): não usa banco.
  if (process.env.REDIRECT_TO) { console.log('REDIRECT_TO definido: sem migrations.'); process.exit(0); }
  const url = process.env.DATABASE_URL;
  if (!url) { console.error('Defina DATABASE_URL.'); process.exit(1); }
  migrate(url)
    .then(async () => {
      // Mudança de hospedagem: copia os dados do banco antigo (só se o novo ainda não tiver lojas).
      const from = process.env.COPY_FROM_URL;
      if (from) {
        const { copyDatabase } = await import('./copy-db');
        await copyDatabase(from, url);
      }
    })
    .catch(err => { console.error(err.message); process.exit(1); });
}
