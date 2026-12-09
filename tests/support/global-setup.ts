import postgres from 'postgres';
import { migrate } from '../../scripts/migrate';

/** Recria o schema do banco de testes e aplica todas as migrations. */
export default async function setup() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error('Defina TEST_DATABASE_URL (banco descartável) para rodar os testes.');
  if (!/test/i.test(url)) throw new Error('Por segurança, TEST_DATABASE_URL precisa conter "test" no nome.');
  process.env.DATABASE_URL = url;
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  await sql.unsafe('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await sql.end();
  await migrate(url, () => {});
}
