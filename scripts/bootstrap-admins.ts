// Promove a superadministrador os e-mails de SUPERADMIN_EMAILS (separados por vírgula) que já tenham conta.
// Roda no início do servidor; é idempotente e registra cada promoção na auditoria.
// Útil onde não há acesso a terminal no servidor (ex.: plano gratuito do Render).
import postgres from 'postgres';

const emails = (process.env.SUPERADMIN_EMAILS ?? '').split(',').map(e => e.trim().toLowerCase()).filter(Boolean);
const url = process.env.DATABASE_URL;
if (!emails.length || !url || process.env.REDIRECT_TO) process.exit(0);

const sql = postgres(url, { max: 1, onnotice: () => {} });
try {
  await sql.begin(async tx => {
    await tx`SELECT set_config('app.scope', 'platform', true)`;
    const rows = await tx<{ id: string }[]>`
      UPDATE users SET platform_role = 'superadmin'
      WHERE email = ANY(${emails}) AND platform_role IS DISTINCT FROM 'superadmin' RETURNING id`;
    for (const r of rows) {
      await tx`INSERT INTO audit_logs(action, target_type, target_id, metadata)
               VALUES ('plataforma.papel_concedido', 'user', ${r.id}, ${tx.json({ papel: 'superadmin', via: 'SUPERADMIN_EMAILS' })})`;
    }
    console.log(`[bootstrap-admins] ${rows.length} usuário(s) promovido(s).`);
  });
} finally {
  await sql.end();
}
