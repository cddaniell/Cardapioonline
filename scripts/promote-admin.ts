// Concede papel de plataforma a um usuário existente: npm run admin:promote -- email@dominio [superadmin|suporte]
import postgres from 'postgres';

const [email, role = 'superadmin'] = process.argv.slice(2);
if (!email || !['superadmin', 'suporte'].includes(role)) { console.error('Uso: npm run admin:promote -- email [superadmin|suporte]'); process.exit(1); }
const url = process.env.DATABASE_URL;
if (!url) { console.error('Defina DATABASE_URL.'); process.exit(1); }
const sql = postgres(url, { max: 1, onnotice: () => {} });
const rows = await sql`UPDATE users SET platform_role = ${role} WHERE email = ${email.toLowerCase()} RETURNING id`;
if (rows.length) {
  await sql.begin(async tx => {
    await tx`SELECT set_config('app.scope', 'platform', true)`;
    await tx`INSERT INTO audit_logs(actor_user_id, action, target_type, target_id, metadata) VALUES (NULL, 'plataforma.papel_concedido', 'user', ${rows[0].id}, ${tx.json({ papel: role, via: 'linha de comando' })})`;
  });
}
console.log(rows.length ? `${email} agora é ${role}. No próximo acesso ao /admin, será pedido o cadastro do MFA.` : 'Usuário não encontrado. Crie a conta em /cadastro primeiro.');
await sql.end();
