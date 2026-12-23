/**
 * PDV, mesas e comandas e funcionários no navegador:
 * venda no balcão com troco; ligar as mesas, abrir comanda, lançar itens e fechar a conta;
 * cadastrar um atendente, que entra com o próprio e-mail e só vê o que o papel permite.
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
const shot = async (p: Page, n: string) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/pdv-${String(++step).padStart(2, '0')}-${n}.png`, fullPage: true }); };
const seen = (l: ReturnType<Page['getByText']>, timeout = 10000) => l.first().waitFor({ timeout }).then(() => true, () => false);
const tablet = { viewport: { width: 1280, height: 900 }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' };
const phone = { ...devices['iPhone 13'], locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' };

async function signupWithStore(browser: Browser, label: string) {
  const page = await (await browser.newContext(tablet)).newPage();
  await page.goto(`${BASE}/cadastro`);
  await page.getByLabel('Nome completo').fill(`Pessoa ${label}`);
  await page.getByLabel('E-mail').fill(`${label}-${run}@exemplo.test`);
  await page.getByLabel('Telefone').fill('(11) 98888-7777');
  await page.getByLabel('WhatsApp', { exact: true }).fill('11988887777');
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
  return { page, store: s as { id: string; slug: string; tenant_id: string } };
}

await sql`DELETE FROM rate_limits`;
const browser = await chromium.launch();
try {
  const { page: a, store } = await signupWithStore(browser, 'pdv');

  console.log('PDV: venda no balcão');
  await a.goto(`${BASE}/dashboard/pdv`);
  const grid = a.getByTestId('produtos-pdv');
  await grid.getByRole('button', { name: /^X-Burguer/ }).click();
  await grid.getByRole('button', { name: /^X-Burguer/ }).click();
  await grid.getByRole('button', { name: /^Refrigerante/ }).click();
  ok(await seen(a.getByTestId('total-itens').getByText('R$ 56,00')), '2 X-Burguer + 1 refrigerante = R$ 56,00');
  await a.getByLabel('Valor recebido (opcional)').fill('60');
  ok(await seen(a.getByTestId('troco').getByText('R$ 4,00')), 'troco calculado na hora');
  await shot(a, 'pdv');
  await a.getByRole('button', { name: /^Registrar venda/ }).click();
  ok(await seen(a.getByText('Venda #1 registrada: R$ 56,00')), 'venda registrada');
  ok(await seen(a.getByTestId('resumo-pdv').getByText('R$ 56,00')), 'resumo do balcão atualizado');
  const [o] = await platform(tx => tx`SELECT channel, status, total_cents, (SELECT count(*)::int FROM order_platform_fees f WHERE f.order_id = orders.id) AS fees FROM orders WHERE store_id = ${store.id}`);
  ok(o.channel === 'balcao' && o.status === 'concluido' && o.total_cents === 5600 && o.fees === 0, 'venda de balcão concluída e sem taxa');

  console.log('Mesas e comandas');
  await a.goto(`${BASE}/dashboard/mesas`);
  ok(await seen(a.getByText('Desligado', { exact: true })), 'começa desligado');
  ok(await seen(a.getByText('As mesas já estão configuradas')), 'mesas já configuradas');
  await a.getByRole('button', { name: 'Ligar mesas e comandas' }).click();
  ok(await seen(a.getByText('Ligado', { exact: true })), 'botão liga as mesas');
  const mesas = a.getByTestId('mesas');
  ok(await seen(mesas.getByRole('listitem').filter({ hasText: /^Mesa 10/ })) && await mesas.getByRole('listitem').count() === 10, '10 mesas prontas');
  await mesas.getByRole('listitem').filter({ hasText: 'Mesa 3' }).getByRole('button', { name: 'Abrir comanda' }).click();
  await a.waitForURL('**/dashboard/mesas/**');
  ok(await seen(a.getByRole('heading', { name: /Mesa 3 · comanda/ })), 'comanda da Mesa 3 aberta');
  await a.getByTestId('produtos-pdv').getByRole('button', { name: /^X-Burguer/ }).click();
  await a.getByRole('button', { name: /^Lançar na comanda/ }).click();
  ok(await seen(a.getByTestId('consumo').getByText('1x X-Burguer')), 'item lançado na comanda');
  await a.getByTestId('produtos-pdv').getByRole('button', { name: /^Refrigerante/ }).click();
  await a.getByRole('button', { name: /^Lançar na comanda/ }).click();
  ok(await seen(a.getByTestId('total-comanda').getByText('R$ 31,00')), 'total da comanda: R$ 31,00');
  await shot(a, 'comanda');
  await a.getByText('Pix', { exact: true }).click();
  await a.getByRole('button', { name: /^Fechar comanda/ }).click();
  await a.waitForURL('**/dashboard/mesas?fechada=1');
  ok(await seen(a.getByText('Comanda fechada e registrada nas vendas.')), 'comanda fechada');
  ok(await seen(mesas.getByRole('listitem').filter({ hasText: 'Mesa 3' }).getByText('Livre')), 'mesa liberada');
  await a.getByRole('button', { name: 'Desligar mesas e comandas' }).click();
  ok(await seen(a.getByText('Mesas e comandas desligadas.')), 'botão desliga as mesas');

  console.log('Funcionários');
  await a.goto(`${BASE}/dashboard/funcionarios`);
  const email = `atendente-${run}@exemplo.test`;
  await a.getByLabel('Nome', { exact: true }).fill('Bia Atendente');
  await a.getByLabel('E-mail (usado para entrar)').fill(email);
  await a.getByLabel('WhatsApp', { exact: true }).fill('11966665555');
  await a.getByLabel('Papel').selectOption('atendente');
  await a.getByLabel(/Senha inicial/).fill('senha-inicial-123');
  await a.getByRole('button', { name: 'Cadastrar acesso' }).click();
  ok(await seen(a.getByText('Passe o e-mail e a senha inicial')), 'acesso cadastrado');
  ok(await seen(a.getByTestId('equipe').getByText('Bia Atendente')), 'aparece na equipe');
  await shot(a, 'funcionarios');

  const f = await (await browser.newContext(phone)).newPage();
  await f.goto(`${BASE}/login`);
  await f.getByLabel('E-mail').fill(email);
  await f.getByLabel('Senha').fill('senha-inicial-123');
  await f.getByRole('button', { name: 'Entrar' }).click();
  // primeiro acesso: o funcionário aceita os termos antes de usar o painel
  await f.waitForURL('**/aceitar-termos');
  ok(await seen(f.getByRole('heading', { name: /Antes de começar, leia os termos/ })), 'funcionário precisa aceitar os termos no primeiro acesso');
  await f.getByRole('button', { name: 'Aceitar e continuar' }).click();
  await f.waitForTimeout(500);
  ok(f.url().endsWith('/aceitar-termos'), 'sem marcar a caixa, não entra');
  await f.getByRole('checkbox').check();
  await f.getByRole('button', { name: 'Aceitar e continuar' }).click();
  await f.waitForURL('**/dashboard');
  ok(true, 'atendente entra com o próprio e-mail e senha');
  const again = await f.goto(`${BASE}/aceitar-termos`);
  ok(again?.url().endsWith('/dashboard') ?? false, 'quem já aceitou não vê a tela de novo');
  await f.getByRole('button', { name: 'Abrir menu' }).click();
  const nav = f.getByRole('navigation', { name: 'Menu principal' });
  ok(await seen(nav.getByText('PDV (balcão)')), 'atendente vê o PDV');
  ok(!(await nav.getByText('Funcionários').count()), 'atendente não vê Funcionários');
  const r = await f.goto(`${BASE}/dashboard/funcionarios`);
  ok(r?.ok() && await seen(f.getByText('Seu papel não permite gerenciar a equipe.')), 'tela de funcionários bloqueada para o atendente');
  await f.goto(`${BASE}/dashboard/conta`);
  await f.getByLabel('Senha atual').fill('senha-inicial-123');
  await f.getByLabel(/^Nova senha/).fill('senha-da-bia-456');
  await f.getByLabel('Repita a nova senha').fill('senha-da-bia-456');
  await f.getByRole('button', { name: 'Trocar senha' }).click();
  ok(await seen(f.getByText('Senha trocada.')), 'atendente troca a própria senha');

  await a.reload();
  await a.getByRole('button', { name: 'Desativar Bia Atendente' }).click();
  ok(await seen(a.getByText('Acesso desativado.')), 'dono desativa o acesso');
  await f.goto(`${BASE}/dashboard/pdv`);
  ok(!f.url().includes('/dashboard/pdv') || await seen(f.getByText(/sem acesso|Nenhum estabelecimento|Criar estabelecimento/i), 3000), 'atendente desativado perde o acesso');

  console.log('\nE2E PDV, mesas e funcionários: tudo certo.');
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
