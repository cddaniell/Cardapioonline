/**
 * Caixa no navegador: o PDV avisa que o caixa está fechado; abre com fundo de troco, vende em dinheiro,
 * faz sangria e fecha contando o dinheiro (falta exige explicação). Histórico e detalhe do caixa fechado.
 */
import { chromium, devices, type Browser, type Page } from 'playwright';
import postgres from 'postgres';

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:3100';
const SHOTS = process.env.E2E_SCREENSHOTS;
const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
const platform = <T,>(fn: (tx: postgres.TransactionSql) => Promise<T>) => sql.begin(async tx => { await tx`SELECT set_config('app.scope', 'platform', true)`; return fn(tx); }) as Promise<T>;
const run = Date.now().toString(36);
function ok(c: unknown, m: string): asserts c { if (!c) throw new Error('FALHOU: ' + m); console.log('  ✓ ' + m); }
let step = 0;
const shot = async (p: Page, n: string) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/caixa-${String(++step).padStart(2, '0')}-${n}.png`, fullPage: true }); };
const seen = (l: ReturnType<Page['getByText']>, timeout = 10000) => l.first().waitFor({ timeout }).then(() => true, () => false);
const phone = { ...devices['iPhone 13'], locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' };

async function signupWithStore(browser: Browser, label: string) {
  const ctx = await browser.newContext(phone);
  const page = await ctx.newPage();
  await page.goto(`${BASE}/cadastro`);
  await page.getByLabel('Nome completo').fill(`Pessoa ${label}`);
  await page.getByLabel('E-mail').fill(`${label}-${run}@exemplo.test`);
  await page.getByLabel('Telefone').fill('(11) 98888-7777');
  await page.getByLabel('WhatsApp').fill('11988887777');
  await page.getByLabel('Senha', { exact: true }).fill('senha-forte-123');
  await page.getByLabel('Confirme a senha').fill('senha-forte-123');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await page.waitForURL('**/onboarding**');
  await page.getByLabel('Nome fantasia').fill(`Lanchonete ${label} ${run}`);
  await page.getByText('Endereço disponível.').waitFor();
  await page.getByLabel('Segmento').selectOption('Lanchonete');
  await page.getByLabel('WhatsApp de atendimento').fill('11977776666');
  await page.getByRole('button', { name: 'Criar estabelecimento' }).click();
  // etapa 3: escolher o plano e começar os 14 dias grátis
  await page.waitForURL('**/assinar**');
  await page.getByLabel('CPF ou CNPJ').fill(cpfE2e());
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Começar 14 dias grátis' }).click();
  await page.waitForURL('**/dashboard?boas-vindas=1');
  const [s] = await platform(tx => tx`SELECT id, slug, tenant_id FROM stores WHERE name = ${`Lanchonete ${label} ${run}`}`);
  await platform(tx => tx`UPDATE users SET email_verified_at = now() WHERE email = ${`${label}-${run}@exemplo.test`}`);
  return { ctx, page, store: s as { id: string; slug: string; tenant_id: string } };
}


await sql`DELETE FROM rate_limits`;
const browser = await chromium.launch();
try {
  const { page: a, store } = await signupWithStore(browser, 'caixa');

  await a.goto(`${BASE}/dashboard/pdv`);
  ok(await seen(a.getByTestId('aviso-caixa-fechado')), 'PDV avisa que o caixa está fechado');
  await a.getByTestId('aviso-caixa-fechado').getByRole('link', { name: 'Abrir caixa' }).click();
  await a.waitForURL('**/dashboard/caixa');
  await a.getByLabel('Fundo de troco (R$)').fill('100,00');
  await a.getByRole('button', { name: 'Abrir caixa' }).click();
  ok(await seen(a.getByTestId('caixa-aberto')), 'caixa aberto');
  ok((await a.getByTestId('esperado').textContent())?.includes('100,00'), 'esperado começa com o fundo de troco');

  // Venda em dinheiro no PDV
  await a.goto(`${BASE}/dashboard/pdv`);
  ok(await a.getByTestId('aviso-caixa-fechado').count() === 0, 'com o caixa aberto o aviso some');
  const grid = a.getByTestId('produtos-pdv');
  await grid.getByRole('button', { name: /^X-Burguer/ }).click();
  await grid.getByRole('button', { name: /^X-Burguer/ }).click();
  await grid.getByRole('button', { name: /^Refrigerante/ }).click();
  await a.getByRole('button', { name: /^Registrar venda/ }).click();
  ok(await seen(a.getByText(/Venda #1 registrada: R\$\s56,00/)), 'venda em dinheiro de R$ 56,00');

  await a.goto(`${BASE}/dashboard/caixa`);
  ok((await a.getByTestId('esperado').textContent())?.includes('156,00'), 'esperado = 100 + 56');
  const sangria = a.getByTestId('form-sangria');
  await sangria.getByLabel('Valor da sangria (R$)').fill('50');
  await sangria.getByLabel('Motivo').fill('Depósito no banco');
  await sangria.getByRole('button', { name: 'Registrar sangria' }).click();
  ok(await seen(a.getByText(/Sangria de R\$\s50,00 registrada/)), 'sangria registrada');
  await a.getByTestId('movimentos-caixa').getByText('Depósito no banco').waitFor();
  ok((await a.getByTestId('esperado').textContent())?.includes('106,00'), 'esperado = 156 − 50');
  await shot(a, 'aberto');

  // Fechamento com falta: pede explicação
  const close = a.getByTestId('form-fechar-caixa');
  await close.getByLabel('Dinheiro contado na gaveta (R$)').fill('105,00');
  await close.getByRole('button', { name: 'Fechar caixa' }).click();
  ok(await seen(a.getByText(/Faltaram R\$\s1,00/)), 'falta de R$ 1,00 exige explicação');
  await close.getByLabel('Observação (obrigatória se sobrar ou faltar)').fill('Moeda perdida');
  await close.getByRole('button', { name: 'Fechar caixa' }).click();
  ok(await seen(a.getByTestId('caixas-fechados').getByText(/Falta R\$\s1,00/)), 'caixa fechado com a falta registrada');
  await a.getByTestId('caixas-fechados').getByRole('link', { name: 'Ver' }).click();
  ok(await seen(a.getByTestId('detalhe-caixa').getByText('Observação: Moeda perdida')), 'detalhe do caixa com a observação');
  await shot(a, 'fechado');

  const [cx] = await platform(tx => tx`SELECT count(*)::int AS n FROM audit_logs WHERE tenant_id = ${store.tenant_id} AND action LIKE 'caixa.%'`);
  ok(cx.n === 3, 'auditoria: aberto, sangria, fechado');
  console.log('caixa: tudo certo');
} finally {
  await browser.close();
  await sql.end();
}

/** CPF válido e diferente a cada execução (o teste grátis vale uma vez por CPF ou CNPJ). */
function cpfE2e() {
  const b = Array.from({ length: 9 }, () => Math.floor(Math.random() * 10));
  const dv = (n: number[]) => { const r = (n.reduce((s, x, i) => s + x * (n.length + 1 - i), 0) * 10) % 11; return r === 10 ? 0 : r; };
  const d1 = dv(b);
  return [...b, d1, dv([...b, d1])].join('');
}
