/** Teste da ativação do primeiro superadmin por código (rodar com banco sem superadmin). */
import { chromium } from 'playwright';
const BASE = process.env.E2E_BASE_URL!, EMAIL = process.env.E2E_EMAIL!, PASS = process.env.E2E_PASS!, CODE = process.env.E2E_CODE!;
const b = await chromium.launch(); const p = await b.newPage();
const ok = (c: unknown, m: string) => { if (!c) throw new Error('FALHOU: ' + m); console.log('  ✓ ' + m); };
await p.goto(`${BASE}/admin/ativar?codigo=errado`);
await p.waitForURL('**/login**');
await p.getByLabel('E-mail').fill(EMAIL); await p.getByLabel('Senha').fill(PASS);
await p.getByRole('button', { name: 'Entrar' }).click();
await p.waitForURL('**/admin/ativar**');
ok(true, 'login devolve para a ativação');
await p.getByRole('button', { name: 'Virar administrador' }).click();
ok(await p.getByText('Código inválido.').waitFor().then(() => true), 'código errado recusado');
await p.getByLabel('Código de ativação').fill(CODE);
await p.getByRole('button', { name: 'Virar administrador' }).click();
await p.waitForURL('**/admin/mfa');
ok(true, 'código certo promove e leva ao MFA');
await b.close();
