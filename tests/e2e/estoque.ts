/**
 * Estoque no navegador: ligar o controle do refrigerante, vender no balcão até zerar,
 * ver o aviso e o "Esgotado" no cardápio, registrar a entrada e o produto voltar sozinho.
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
const shot = async (p: Page, n: string) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/estoque-${String(++step).padStart(2, '0')}-${n}.png`, fullPage: true }); };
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
  const { page: a, store } = await signupWithStore(browser, 'estoque');
  await platform(tx => tx`UPDATE stores SET is_published = true WHERE id = ${store.id}`);
  const [soda] = await platform(tx => tx`SELECT id FROM products WHERE store_id = ${store.id} AND name = 'Refrigerante lata 350 ml'`);
  const qtd = () => a.getByTestId(`qtd-${soda.id}`);

  console.log('Ligar o controle');
  await a.goto(`${BASE}/dashboard/estoque`);
  ok(await seen(a.getByText(/comece pelos itens que você compra pronto/)), 'dica para começar');
  await a.getByLabel('Quantidade de Refrigerante lata 350 ml agora').fill('2');
  await a.getByLabel('Mínimo de Refrigerante lata 350 ml').fill('1');
  await a.getByRole('form', { name: 'Controlar estoque de Refrigerante lata 350 ml' }).getByRole('button', { name: 'Controlar estoque' }).click();
  ok(await seen(qtd()) && (await qtd().textContent()) === '2', 'refrigerante com 2 unidades');

  console.log('Vender no balcão até zerar');
  await a.goto(`${BASE}/dashboard/pdv`);
  const grid = a.getByTestId('produtos-pdv');
  await grid.getByRole('button', { name: /^Refrigerante lata/ }).click();
  await grid.getByRole('button', { name: /^Refrigerante lata/ }).click();
  await a.getByRole('radiogroup', { name: 'Forma de pagamento' }).getByText('Dinheiro', { exact: true }).click();
  await a.getByRole('button', { name: /^Registrar venda/ }).click();
  ok(await seen(a.getByText(/Venda #\d+ registrada/)), 'venda registrada');

  await a.goto(`${BASE}/dashboard`);
  ok(await seen(a.getByTestId('aviso-estoque-inicio')), 'aviso de estoque baixo no início');
  await a.goto(`${BASE}/dashboard/estoque`);
  ok((await qtd().textContent()) === '0', 'estoque zerado');
  ok(await seen(a.getByTestId('aviso-estoque').getByText('Esgotado:')), 'aviso de esgotado no estoque');
  ok(await seen(a.getByTestId('movimentacoes').getByText(/Venda/).first()), 'venda nas movimentações');
  await shot(a, 'zerado');

  const c = await (await browser.newContext(phone)).newPage();
  await c.goto(`${BASE}/loja/${store.slug}`);
  ok(await seen(c.getByRole('button', { name: /Refrigerante lata 350 ml.*Esgotado/ })), 'cardápio mostra o refrigerante esgotado');

  console.log('Entrada de mercadoria');
  await a.getByRole('button', { name: 'Entrada' }).click();
  const form = a.getByTestId('mov-entrada');
  await form.getByLabel('Quantas chegaram').fill('12');
  await form.getByLabel('Observação (opcional)').fill('compra no atacado');
  await form.getByRole('button', { name: 'Salvar' }).click();
  await a.waitForFunction(id => document.querySelector(`[data-testid="qtd-${id}"]`)?.textContent === '12', soda.id);
  ok(true, 'estoque com 12 depois da entrada');
  await c.reload();
  ok(await seen(c.getByRole('button', { name: /^Refrigerante lata 350 ml(?!.*Esgotado).*R\$\s6,00/ })), 'refrigerante volta ao cardápio sozinho');
  await shot(a, 'entrada');
  console.log('Estoque OK');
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
