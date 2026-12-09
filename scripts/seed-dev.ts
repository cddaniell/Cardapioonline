// Dados de DEMONSTRAÇÃO para desenvolvimento. Recusa rodar em produção.
import postgres from 'postgres';
import { hashPassword } from '../src/server/auth/password';

if (process.env.NODE_ENV === 'production') { console.error('seed-dev não roda em produção.'); process.exit(1); }
const url = process.env.DATABASE_URL;
if (!url) { console.error('Defina DATABASE_URL.'); process.exit(1); }
const sql = postgres(url, { max: 1, onnotice: () => {} });

await sql.begin(async tx => {
  await tx`SELECT set_config('app.scope', 'platform', true)`;
  const [exists] = await tx`SELECT 1 FROM stores WHERE slug = 'demo-hamburgueria'`;
  if (exists) { console.log('Dados de demonstração já existem.'); return; }
  const pw = await hashPassword('demo-senha-123');
  const [owner] = await tx`
    INSERT INTO users(full_name, email, phone, whatsapp, password_hash, email_verified_at, terms_accepted_at, terms_version)
    VALUES ('Demonstração (dados fictícios)', 'demo@exemplo.test', '11900000000', '11900000000', ${pw}, now(), now(), 'dev') RETURNING id`;
  const [tenant] = await tx`INSERT INTO tenants(name, created_by) VALUES ('[DEMO] Hamburgueria de Demonstração', ${owner.id}) RETURNING id`;
  await tx`INSERT INTO stores(tenant_id, slug, name, segment, description, whatsapp, city, state, is_published)
           VALUES (${tenant.id}, 'demo-hamburgueria', 'Hamburgueria de Demonstração', 'Hamburgueria',
                   'Loja fictícia para demonstração da plataforma.', '11900000000', 'São Paulo', 'SP', true)`;
  await tx`INSERT INTO tenant_memberships(tenant_id, user_id, role_id) SELECT ${tenant.id}, ${owner.id}, id FROM roles WHERE tenant_id IS NULL AND key = 'proprietario'`;
  await tx`INSERT INTO subscriptions(tenant_id, plan_id, status) SELECT ${tenant.id}, id, 'cortesia' FROM plans WHERE code = 'profissional'`;
  await tx`INSERT INTO platform_settings(key, value) VALUES ('loja_demonstracao', '{"slug": "demo-hamburgueria"}') ON CONFLICT (key) DO NOTHING`;
  console.log('Criado: demo@exemplo.test / demo-senha-123 (loja /loja/demo-hamburgueria)');
});
await sql.end();
