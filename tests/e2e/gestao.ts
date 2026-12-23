/**
 * Relatórios, clientes e financeiro no navegador: duas vendas no balcão com telefone,
 * o relatório do dia, a lista de clientes com busca e a planilha, e o financeiro com uma despesa.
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
const shot = async (p: Page, n: string) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/gestao-${String(++step).padStart(2, '0')}-${n}.png`, fullPage: true }); };
const seen = (l: ReturnType<Page['getByText']>, timeout = 10000) => l.first().waitFor({ timeout }).then(() => true, () => false);
const tablet = { viewport: { width: 1280, height: 900 }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' };
const phone = { ...devices['iPhone 13'], locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' };

async function signupWithStore(browser: Browser, label: string) {
  const page = await (await browser.newContext(tablet)).newPage();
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
  return { page, store: s as { id: string; slug: string; tenant_id: string } };
}

await sql`DELETE FROM rate_limits`;
const browser = await chromium.launch();
try {
  const { page: a } = await signupWithStore(browser, 'gestao');

  console.log('Vendas no balcão com cliente');
  for (const [name, phone, pay] of [['Maria Freguesa', '(11) 91234-5678', 'Pix'], ['João Novo', '(11) 99876-5432', 'Dinheiro']] as const) {
    await a.goto(`${BASE}/dashboard/pdv`);
    const grid = a.getByTestId('produtos-pdv');
    await grid.getByRole('button', { name: /^X-Burguer/ }).click();
    await a.getByRole('radiogroup', { name: 'Forma de pagamento' }).getByText(pay, { exact: true }).click();
    await a.getByLabel('Nome do cliente (opcional)').fill(name);
    await a.getByLabel('Telefone (opcional)').fill(phone);
    await a.getByRole('button', { name: /^Registrar venda/ }).click();
    ok(await seen(a.getByText(/Venda #\d+ registrada: R\$\s25,00/)), `venda de ${name} registrada`);
  }

  console.log('Relatórios');
  await a.goto(`${BASE}/dashboard/relatorios?periodo=hoje`);
  ok(await seen(a.getByTestId('resumo-relatorio').getByText('R$ 50,00')), 'vendas de hoje: R$ 50,00');
  ok(await seen(a.getByTestId('resumo-relatorio').getByText('2 pedidos')), '2 pedidos no dia');
  ok(await seen(a.getByTestId('mais-vendidos-relatorio').getByText('X-Burguer')), 'X-Burguer entre os mais vendidos');
  ok(await seen(a.getByText('Balcão (PDV)')), 'vendas por canal');
  ok(await seen(a.getByText(/Horário de mais movimento/)), 'dica do horário de pico');
  await a.getByRole('link', { name: 'Últimos 7 dias' }).click();
  ok(await seen(a.getByTestId('grafico-dias')), 'gráfico de vendas por dia na semana');
  await shot(a, 'relatorios');
  const [dl] = await Promise.all([a.waitForEvent('download'), a.getByRole('link', { name: /Baixar planilha/ }).click()]);
  const sales = await (await import('node:fs/promises')).readFile((await dl.path())!, 'utf8');
  ok(sales.includes('Pedido;Data;Canal') && !sales.includes('Maria'), 'planilha de vendas baixada, sem nome de cliente');

  console.log('Clientes');
  await a.goto(`${BASE}/dashboard/clientes`);
  const list = a.getByTestId('lista-clientes');
  ok(await seen(list.getByText('Maria Freguesa')) && await seen(list.getByText('João Novo')), 'clientes do balcão aparecem');
  ok(await seen(list.getByText('Novo').first()), 'cliente com 1 pedido marcado como novo');
  await a.getByPlaceholder('Buscar por nome ou WhatsApp').fill('9876');
  await a.getByRole('button', { name: 'Buscar' }).click();
  ok(await seen(list.getByText('João Novo')) && !(await list.getByText('Maria Freguesa').count()), 'busca pelo número');
  ok((await list.getByRole('link', { name: 'WhatsApp' }).first().getAttribute('href'))!.startsWith('https://wa.me/5511998765432'), 'botão de WhatsApp do cliente');
  await shot(a, 'clientes');
  const [dl2] = await Promise.all([a.waitForEvent('download'), a.getByRole('link', { name: /Baixar lista/ }).click()]);
  const people = await (await import('node:fs/promises')).readFile((await dl2.path())!, 'utf8');
  ok(people.includes('Maria Freguesa') && people.includes('(11) 91234-5678'), 'lista de clientes baixada');
  const [log] = await platform(tx => tx`SELECT metadata FROM audit_logs a JOIN stores s ON s.tenant_id = a.tenant_id WHERE s.name = ${`Lanchonete gestao ${run}`} AND a.action = 'clientes.exportados'`);
  ok(log?.metadata?.linhas === 2, 'exportação de clientes registrada na auditoria');

  console.log('Financeiro');
  await a.goto(`${BASE}/dashboard/financeiro?periodo=hoje`);
  ok(await seen(a.getByTestId('resultado-financeiro').getByText('R$ 50,00')), 'entradas do dia');
  await a.getByRole('button', { name: 'Lançar despesa' }).click();
  const form = a.getByTestId('form-despesa');
  await form.getByLabel('Descrição').fill('Pão de hambúrguer');
  await form.getByLabel('Valor (R$)').fill('20,00');
  await form.getByLabel('Já está paga').check();
  await form.getByRole('button', { name: 'Lançar despesa' }).click();
  ok(await seen(a.getByTestId('despesas-pagas').getByText('Pão de hambúrguer')), 'despesa paga lançada');
  ok(await seen(a.getByTestId('resultado-financeiro').getByText('R$ 30,00')), 'sobrou R$ 30,00 (50 − 20)');
  await a.getByRole('button', { name: 'Lançar despesa' }).click();
  await form.getByLabel('Descrição').fill('Conta de luz');
  await form.getByLabel('Valor (R$)').fill('80');
  await form.getByLabel('Vencimento ou data da compra').fill('2020-01-10');
  await form.getByRole('button', { name: 'Lançar despesa' }).click();
  ok(await seen(a.getByTestId('aviso-atrasadas')), 'aviso de conta vencida');
  const luz = a.getByTestId('despesas-abertas').getByRole('listitem').filter({ hasText: 'Conta de luz' });
  ok(await seen(luz.getByText('Vencida')), 'conta marcada como vencida');
  await luz.getByRole('button', { name: 'Paguei' }).click();
  ok(await seen(a.getByTestId('despesas-pagas').getByText('Conta de luz')), 'conta marcada como paga');
  ok(await a.getByTestId('aviso-atrasadas').count() === 0, 'aviso some depois de pagar');
  await shot(a, 'financeiro');

  console.log('Celular');
  const m = await (await browser.newContext(phone)).newPage();
  await m.context().addCookies(await a.context().cookies());
  for (const path of ['relatorios', 'clientes', 'financeiro']) {
    await m.goto(`${BASE}/dashboard/${path}`);
    ok(await m.evaluate(() => document.documentElement.scrollWidth) <= 400, `${path} cabe no celular`);
  }

  console.log('\nE2E relatórios, clientes e financeiro: tudo certo.');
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
