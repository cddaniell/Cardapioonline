import postgres from 'postgres';
import { migrate } from '../../scripts/migrate';

/** Recria o schema do banco de testes e aplica todas as migrations. */
export default async function setup() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error('Defina TEST_DATABASE_URL (banco descartável) para rodar os testes.');
  if (!/test/i.test(url)) throw new Error('Por segurança, TEST_DATABASE_URL precisa conter "test" no nome.');
  process.env.DATABASE_URL = url;
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  // Recria o schema em uso: `public` no CI; `cardapio` quando o banco imita o Supabase
  // (usuário do site com search_path = cardapio, extensions; ver deploy/supabase).
  const [{ schema }] = await sql`SELECT current_schema() AS schema`;
  await sql.unsafe(`DROP SCHEMA "${schema}" CASCADE; CREATE SCHEMA "${schema}";`);
  await sql.end();
  await migrate(url, () => {});
}
