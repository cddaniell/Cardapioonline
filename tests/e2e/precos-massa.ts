/**
 * Cardápio em massa no navegador: reajusta 10% nos Lanches (com confirmação) e o cliente vê o preço novo;
 * pizza com regra "preço fixo" cobra a pizza escolhida primeiro.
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
const shot = async (p: Page, n: string) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/massa-${String(++step).padStart(2, '0')}-${n}.png`, fullPage: true }); };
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
  const { page: a, store } = await signupWithStore(browser, 'massa');
  await platform(tx => tx`UPDATE stores SET is_published = true WHERE id = ${store.id}`);
  const [before] = await platform(tx => tx`SELECT p.price_cents FROM products p WHERE p.store_id = ${store.id} AND p.name = 'X-Burguer'`);
  ok(before.price_cents === 2500, 'X-Burguer começa em R$ 25,00');

  await a.goto(`${BASE}/dashboard/cardapio`);
  await a.getByText('Reajustar preços de vários produtos').click();
  const f = a.getByTestId('form-precos-massa');
  await f.getByLabel('Produtos').selectOption({ label: 'Lanches' });
  await f.getByLabel('Quanto').fill('10');
  a.once('dialog', d => d.accept());
  await f.getByRole('button', { name: 'Reajustar preços' }).click();
  ok(await seen(a.getByText(/Preços reajustados: \d+ produto/)), 'reajuste aplicado');
  await shot(a, 'reajuste');
  const [after] = await platform(tx => tx`SELECT price_cents FROM products WHERE store_id = ${store.id} AND name = 'X-Burguer'`);
  ok(after.price_cents === 2750, 'X-Burguer foi para R$ 27,50');
  const [soda] = await platform(tx => tx`SELECT p.price_cents FROM products p JOIN menu_categories c ON c.id = p.category_id WHERE p.store_id = ${store.id} AND c.name <> 'Lanches' AND p.name LIKE 'Refrigerante%'`);
  ok(soda.price_cents === 600, 'bebida (outra categoria) não mudou');

  const c = await (await browser.newContext(phone)).newPage();
  await c.goto(`${BASE}/loja/${store.slug}`);
  ok(await seen(c.getByRole('button', { name: /^X-Burguer.*R\$\s27,50/ })), 'cliente vê o preço novo');

  // Pizza com preço fixo
  await platform(async tx => {
    const [cat] = await tx`INSERT INTO menu_categories (tenant_id, store_id, name, kind, pizza_max_flavors, position) VALUES (${store.tenant_id}, ${store.id}, 'Pizzas', 'pizza', 2, 9) RETURNING id`;
    await tx`INSERT INTO products (tenant_id, store_id, category_id, name, price_cents, position) VALUES (${store.tenant_id}, ${store.id}, ${cat.id}, 'Mussarela', 4000, 1), (${store.tenant_id}, ${store.id}, ${cat.id}, 'Camarão', 6000, 2)`;
  });
  await a.goto(`${BASE}/dashboard/cardapio`);
  await a.getByLabel('Preço fixo: o da pizza escolhida').check();
  await a.getByRole('button', { name: 'Salvar regra' }).click();
  ok(await seen(a.getByText('Regra da pizza salva.')), 'regra "preço fixo" salva');
  await c.reload();
  ok(await seen(c.getByText(/Cobra-se o preço da pizza escolhida/)), 'cliente vê a regra da pizza');
  await c.getByRole('button', { name: /^Mussarela/ }).click();
  await c.getByRole('dialog').getByText('Camarão').click();
  ok(await seen(c.getByRole('dialog').getByRole('button', { name: /Adicionar.*R\$\s40,00/ })), 'meia Mussarela + meia Camarão cobra R$ 40,00 (preço fixo)');
  console.log('precos-massa: tudo certo');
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
