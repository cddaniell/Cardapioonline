/**
 * App instalável e PDV sem internet: manifesto do painel, service worker com página "Sem internet",
 * vendas do PDV feitas sem conexão ficam salvas no aparelho e são enviadas sozinhas quando a internet volta
 * (sem duplicar); venda recusada no envio (preço mudou) fica para conferir e descartar.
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
const shot = async (p: Page, n: string) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/pwa-${String(++step).padStart(2, '0')}-${n}.png`, fullPage: true }); };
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
  const { page: a, store } = await signupWithStore(browser, 'pwa');
  const ctx = a.context();
  await a.goto(`${BASE}/dashboard/pdv`);
  const href = await a.locator('link[rel="manifest"]').getAttribute('href');
  ok(href === '/painel.webmanifest', 'painel aponta para o manifesto do app');
  const man = await (await a.request.get(`${BASE}${href}`)).json();
  ok(man.display === 'standalone' && man.start_url === '/dashboard/pedidos' && man.icons.length >= 2, 'manifesto: tela cheia, abre nos pedidos, com ícones');
  await a.goto(`${BASE}/loja/${store.slug}`);
  ok(await a.locator('link[rel="manifest"]').count() === 0, 'cardápio público não vira o app do painel');
  await a.goto(`${BASE}/dashboard/pdv`);
  ok(await a.evaluate(() => navigator.serviceWorker.ready.then(r => !!r.active)), 'service worker ativo');
  await a.reload();
  await a.waitForFunction(() => !!navigator.serviceWorker.controller);
  const other = await ctx.newPage();

  const grid = a.getByTestId('produtos-pdv');
  const sell = async () => {
    await grid.getByRole('button', { name: /^X-Burguer/ }).click();
    await a.getByRole('button', { name: /^Registrar venda/ }).click();
  };

  // Sem internet
  await ctx.setOffline(true);
  ok(await seen(a.getByTestId('aviso-sem-internet')), 'aviso "Sem internet" com o sinal de Wi-Fi aparece no canto');
  await sell();
  ok(await seen(a.getByText(/Sem internet: venda de R\$\s25,00 salva neste aparelho/)), 'venda salva no aparelho');
  await sell();
  ok(await seen(a.getByTestId('fila-offline').getByText('2 venda(s) salva(s) neste aparelho esperando internet.')), 'fila mostra 2 vendas esperando');
  const count = async () => (await platform(tx => tx`SELECT count(*)::int AS n FROM orders WHERE store_id = ${store.id}`))[0].n as number;
  ok(await count() === 0, 'nada chegou ao servidor ainda');

  const offlinePage = await other.goto(`${BASE}/dashboard/pedidos`);
  ok(offlinePage?.fromServiceWorker(), 'navegação offline respondida pelo service worker');
  ok(await seen(other.getByTestId('pagina-offline')), 'página aberta sem internet mostra "Sem internet" (do service worker)');
  await other.close();
  await shot(a, 'offline');

  // Internet volta: envia sozinho, sem duplicar
  await ctx.setOffline(false);
  ok(await seen(a.getByText('2 vendas salvas no aparelho foram enviadas.'), 30000), 'internet voltou: as 2 vendas foram enviadas sozinhas');
  ok(await seen(a.getByTestId('aviso-internet-voltou'), 15000), 'aviso verde "Internet voltou" aparece');
  ok(await count() === 2, 'servidor recebeu exatamente 2 vendas');
  ok(await a.getByTestId('fila-offline').count() === 0, 'fila vazia');

  // Venda salva sem internet com preço que mudou depois: recusada no envio, fica para conferir
  await ctx.setOffline(true);
  await sell();
  await platform(tx => tx`UPDATE products SET price_cents = price_cents + 100 WHERE store_id = ${store.id} AND name = 'X-Burguer'`);
  await ctx.setOffline(false);
  ok(await seen(a.getByTestId('venda-recusada'), 30000), 'venda com preço antigo foi recusada e ficou para conferir');
  ok(await count() === 2, 'venda recusada não entrou');
  await shot(a, 'recusada');
  await a.getByTestId('venda-recusada').getByRole('button', { name: 'Descartar' }).click();
  ok(await a.getByTestId('fila-offline').count() === 0, 'descartada');
  // Wi-Fi ligado, mas a internet da operadora caiu: o navegador continua "online".
  // A página percebe porque o servidor não responde e mostra o mesmo aviso.
  await a.route('**/api/ping', r => r.abort('internetdisconnected'));
  await a.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });
  await a.waitForTimeout(500);
  await a.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });
  ok(await a.evaluate(() => navigator.onLine), 'navegador continua achando que está online (rede local)');
  ok(await seen(a.getByTestId('aviso-sem-internet'), 15000), 'rede local sem internet: aviso aparece mesmo com o Wi-Fi ligado');
  await a.unroute('**/api/ping');
  await a.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });
  ok(await seen(a.getByTestId('aviso-internet-voltou'), 15000), 'internet voltou na rede local: aviso verde');
  console.log('pwa-offline: tudo certo');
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
