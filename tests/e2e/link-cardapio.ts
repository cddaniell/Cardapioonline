/**
 * Link do cardápio no navegador: trocar o link em Configurações e o link antigo
 * continuar levando para o cardápio (cartaz e QR Code já divulgados).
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
const shot = async (p: Page, n: string) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/link-${String(++step).padStart(2, '0')}-${n}.png`, fullPage: true }); };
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
  const { page: a, store } = await signupWithStore(browser, 'link');
  await platform(tx => tx`UPDATE stores SET is_published = true WHERE id = ${store.id}`);
  const novo = `ze-lanches-${run}`;

  console.log('Trocar o link');
  await a.goto(`${BASE}/dashboard/configuracoes`);
  const form = a.getByTestId('form-link');
  ok(await seen(form.getByTestId('link-atual').getByText(`/loja/${store.slug}`)), 'mostra o link atual');
  await form.getByLabel('Novo link').fill('Admin');
  ok(await seen(form.getByText('Este endereço é reservado. Escolha outro.')), 'recusa link reservado');
  await form.getByLabel('Novo link').fill(novo);
  ok(await seen(form.getByText('Link disponível.')), 'link novo disponível');
  await shot(a, 'configuracoes');
  await form.getByRole('button', { name: 'Salvar link' }).click();
  ok(await seen(form.getByText(/Link trocado/)), 'link trocado');
  ok(await seen(form.getByTestId('link-atual').getByText(`/loja/${novo}`)), 'link atual atualizado');
  ok(await seen(form.getByTestId('link-curto').getByText(`/${novo}`)), 'mostra o link curto');
  ok(await seen(form.getByText(`/loja/${store.slug}`, { exact: false })), 'link antigo listado');

  console.log('Cliente com o link antigo');
  const c = await (await browser.newContext(phone)).newPage();
  await c.goto(`${BASE}/loja/${store.slug}`);
  await c.waitForURL(`**/loja/${novo}`);
  ok(await seen(c.getByRole('heading', { name: `Lanchonete link ${run}` })), 'link antigo abre o cardápio no link novo');
  await c.goto(`${BASE}/loja/${store.slug}/finalizar`);
  // Depois do redirecionamento, quem não tem conta de cliente vai entrar e volta para o finalizar da loja nova.
  await c.waitForURL(u => u.pathname === `/loja/${novo}/finalizar` || u.searchParams.get('voltar') === `/loja/${novo}/finalizar`);
  ok(true, 'página de finalizar também redireciona');
  console.log('Link curto');
  await c.goto(`${BASE}/${novo}`);
  await c.waitForURL(`**/loja/${novo}`);
  ok(await seen(c.getByRole('heading', { name: `Lanchonete link ${run}` })), 'link curto abre o cardápio');
  await c.goto(`${BASE}/${store.slug}`);
  await c.waitForURL(`**/loja/${novo}`);
  ok(true, 'link curto antigo também leva ao link novo');
  ok((await c.goto(`${BASE}/loja-que-nao-existe-${run}`))?.status() === 404, 'link curto de loja inexistente dá 404');
  await c.goto(`${BASE}/precos`);
  ok(await seen(c.getByRole('heading', { level: 1 })) && c.url().endsWith('/precos'), 'páginas do site continuam no lugar');
  console.log('Link do cardápio OK');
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
