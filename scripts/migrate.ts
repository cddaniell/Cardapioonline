import { migrate } from '../src/server/migrations';

export { migrate };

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
