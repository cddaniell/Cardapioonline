/**
 * Tela da cozinha (KDS) no navegador, em tablet: venda do balcão mandada para o preparo aparece na cozinha
 * com a observação do item; estação filtra os itens; pedido alterado aparece em destaque;
 * cozinha começa o preparo e marca pronto.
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
const shot = async (p: Page, n: string) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/cozinha-${String(++step).padStart(2, '0')}-${n}.png`, fullPage: true }); };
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
  const { page: a, store } = await signupWithStore(browser, 'cozinha');
  await a.goto(`${BASE}/dashboard/pdv`);
  const grid = a.getByTestId('produtos-pdv');
  await grid.getByRole('button', { name: /^X-Burguer/ }).click();
  await grid.getByRole('button', { name: /^Refrigerante/ }).click();
  await a.getByLabel('Observação (opcional)').fill('Cliente com pressa');
  await a.getByText('Mandar para o preparo').click();
  await a.getByRole('button', { name: /^Registrar venda/ }).click();
  ok(await seen(a.getByText(/Venda #1 registrada/)), 'venda do balcão mandada para o preparo');

  const k = await (await browser.newContext({ viewport: { width: 1024, height: 768 }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', storageState: await a.context().storageState() })).newPage();
  await k.goto(`${BASE}/dashboard/cozinha`);
  const ticket = k.getByTestId('ticket-cozinha');
  ok(await seen(k.getByTestId('coluna-a-preparar').getByText('#1')), 'pedido aparece em "A preparar"');
  ok(await seen(ticket.getByText('Pedido: Cliente com pressa')), 'observação do pedido no ticket');

  // Estação: só bebidas
  await k.getByTestId('estacoes').getByRole('link', { name: 'Bebidas' }).click();
  await k.waitForURL('**estacao=**');
  ok(await seen(ticket.getByText(/1x Refrigerante/)) && await ticket.getByText(/X-Burguer/).count() === 0, 'estação Bebidas mostra só a bebida');
  ok(await seen(ticket.getByText('+ 1 item(ns) de outra estação')), 'avisa que há item de outra estação');
  await k.getByTestId('estacoes').getByRole('link', { name: 'Tudo' }).click();
  await k.waitForURL(u => !u.search.includes('estacao'));

  // Alteração no pedido aparece em destaque na cozinha (a tela se atualiza sozinha)
  const [o] = await platform(tx => tx`SELECT id FROM orders WHERE store_id = ${store.id}`);
  await a.goto(`${BASE}/dashboard/pedidos/${o.id}`);
  await a.getByRole('button', { name: 'Aumentar X-Burguer' }).click();
  ok(await seen(a.getByText(/X-Burguer: 1 → 2/)), 'balcão aumentou o lanche');
  ok(await seen(k.getByTestId('alterado-cozinha').getByText(/X-Burguer: 1 → 2/), 20000), 'cozinha vê "ALTERADO" sem recarregar');
  ok(await seen(ticket.getByText(/2x X-Burguer/)), 'quantidade nova no ticket');
  await shot(k, 'ticket');

  await ticket.getByRole('button', { name: 'Começar preparo' }).click();
  ok(await seen(k.getByTestId('coluna-em-preparo').getByText('#1')), 'foi para "Em preparo"');
  await k.getByTestId('ticket-cozinha').getByRole('button', { name: 'Pronto' }).click();
  ok(await seen(k.getByText('Nada para preparar agora.')), 'pronto: sai da cozinha');
  const [st] = await platform(tx => tx`SELECT status FROM orders WHERE id = ${o.id}`);
  ok(st.status === 'pronto_retirada', 'balcão: pronto para retirar');
  console.log('cozinha: tudo certo');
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
