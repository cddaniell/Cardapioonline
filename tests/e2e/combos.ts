/**
 * Combos e cardápio completo no navegador:
 * combo de exemplo na loja nova, modelos prontos de adicionais, montar combo com troca mais cara
 * e o cliente comprando o combo na vitrine com o preço "de/por".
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
const shot = async (p: Page, n: string) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/combo-${String(++step).padStart(2, '0')}-${n}.png`, fullPage: true }); };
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
  const { page: a, store } = await signupWithStore(browser, 'combo');

  console.log('Cardápio da loja nova');
  await a.goto(`${BASE}/dashboard/cardapio`);
  const comboRow = a.getByRole('listitem').filter({ hasText: 'Combo X-Burguer' });
  ok(await seen(comboRow.getByText('Combo', { exact: true })), 'loja nova já tem um combo de exemplo');
  ok(await seen(comboRow.getByText('Promoção')), 'combo de exemplo com preço "de/por"');

  console.log('Modelos prontos de adicionais');
  await a.goto(`${BASE}/dashboard/cardapio/adicionais`);
  await a.getByTestId('modelos-adicionais').getByRole('button', { name: 'Criar Adicionais' }).click();
  ok(await seen(a.getByText('Bacon (+R$ 4,00)', { exact: false })), 'modelo "Adicionais" criado com bacon a R$ 4,00');
  await a.getByTestId('modelos-adicionais').getByRole('button', { name: 'Criar Ponto da carne' }).click();
  ok(await seen(a.getByText('Mal passado · Ao ponto · Bem passado')), 'modelo "Ponto da carne" criado');

  console.log('Montar combo');
  await a.goto(`${BASE}/dashboard/cardapio/produto/novo`);
  await a.getByLabel('Nome', { exact: true }).fill('Suco natural');
  await a.getByLabel('Categoria').selectOption({ label: 'Bebidas' });
  await a.getByLabel('Preço de venda').fill('9,00');
  await a.getByRole('button', { name: 'Criar produto' }).click();
  await a.waitForURL('**/dashboard/cardapio?salvo=**');

  await a.getByRole('link', { name: 'Novo combo' }).click();
  await a.waitForURL('**/combo/novo');
  await a.getByLabel('Nome do combo').fill('Combo Casa');
  await a.getByLabel('Descrição').fill('Lanche + bebida à escolha');
  const e1 = a.getByTestId('etapa-1');
  await e1.getByRole('checkbox', { name: /X-Burguer/ }).check();
  const e2 = a.getByTestId('etapa-2');
  await e2.getByRole('checkbox', { name: /Refrigerante/ }).check();
  await e2.getByRole('checkbox', { name: /Suco natural/ }).check();
  await e2.getByLabel('Valor a mais de Suco natural na etapa 2').fill('2,00');
  ok(await seen(a.getByTestId('separado').getByText('R$ 31,00')), 'mostra quanto sai comprando separado');
  await a.getByLabel('Preço do combo').fill('28,00');
  await a.getByLabel('Preço "de" (opcional)').fill('31,00');
  await shot(a, 'montar-combo');
  await a.getByRole('button', { name: 'Criar combo' }).click();
  await a.waitForURL('**/dashboard/cardapio?salvo=**');
  ok(await seen(a.getByRole('listitem').filter({ hasText: 'Combo Casa' }).getByText('2 etapa(s)', { exact: false })), 'combo criado com 2 etapas');
  const [c] = await platform(tx => tx`SELECT price_cents, compare_at_cents, kind FROM products WHERE store_id = ${store.id} AND name = 'Combo Casa'`);
  ok(c.price_cents === 2800 && c.compare_at_cents === 3100 && c.kind === 'combo', 'preço em centavos e tipo combo no banco');

  console.log('Cliente compra o combo');
  await platform(tx => tx`UPDATE stores SET is_published = true WHERE id = ${store.id}`);
  const cl = await (await browser.newContext(phone)).newPage();
  await cl.goto(`${BASE}/loja/${store.slug}`);
  const card = cl.getByRole('button', { name: /^Combo Casa/ }).last();
  ok(await seen(card), 'combo aparece na vitrine');
  ok(await seen(card.getByText('R$ 31,00')) && await seen(card.getByText('-10%')), 'preço "de" riscado e desconto');
  await card.click();
  const dlg = cl.getByRole('dialog');
  ok(await seen(dlg.getByText('Economize R$ 3,00')), 'mostra a economia');
  ok(await dlg.getByRole('radio', { name: /X-Burguer/ }).isChecked(), 'etapa com uma opção só já vem marcada');
  await dlg.getByText('Suco natural').click();
  ok(await seen(dlg.getByRole('button', { name: 'Adicionar · R$ 30,00' })), 'trocar por suco soma R$ 2,00');
  await shot(cl, 'cliente-combo');
  await dlg.getByRole('button', { name: /^Adicionar/ }).click();
  ok(await seen(cl.getByText('Ver carrinho (1)')), 'combo no carrinho');

  console.log('\nE2E combos: tudo certo.');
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
