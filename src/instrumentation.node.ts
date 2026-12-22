import { join } from 'node:path';
import { migrate } from './server/migrations';

/** App Hosting pode aplicar migrations ao subir sem executar o comando de CLI. */
export async function registerNode() {
  if (process.env.RUN_MIGRATIONS_ON_START !== '1') return;
  const url = process.env.DATABASE_URL;
  if (!url) return;
  await migrate(url, console.log, join(process.cwd(), 'db', 'migrations'));
}
