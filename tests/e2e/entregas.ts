/**
 * Entregas, mapa e cardápio inicial no navegador (celular):
 * a loja nova já nasce com X-Burguer, refrigerante e o setor Centro; o dono marca a loja no mapa;
 * o cliente marca o local da entrega pelo GPS; a loja vê o ponto no pedido e no módulo Entregas.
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
const shot = async (p: Page, n: string) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/entregas-${String(++step).padStart(2, '0')}-${n}.png`, fullPage: true }); };
const seen = (l: ReturnType<Page['getByText']>, timeout = 10000) => l.first().waitFor({ timeout }).then(() => true, () => false);
const STORE_GPS = { latitude: -23.561414, longitude: -46.655881 };
const CLIENT_GPS = { latitude: -23.563210, longitude: -46.654250 };
const phone = (gps: { latitude: number; longitude: number }) => ({ ...devices['iPhone 13'], locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', geolocation: gps, permissions: ['geolocation'] });

async function signupWithStore(browser: Browser, label: string) {
  const page = await (await browser.newContext(phone(STORE_GPS))).newPage();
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
  console.log('Loja nova já vem com cardápio e setor de entrega');
  const { page: a, store } = await signupWithStore(browser, 'entregas');
  await a.goto(`${BASE}/dashboard/cardapio`);
  ok(await seen(a.getByText('X-Burguer')), 'X-Burguer já cadastrado');
  ok(await seen(a.getByText('Refrigerante lata 350 ml')), 'refrigerante já cadastrado');
  ok(await seen(a.getByText('Bebidas')), 'categoria Bebidas criada');
  await shot(a, 'cardapio-inicial');

  console.log('Dono marca a loja no mapa');
  await a.goto(`${BASE}/dashboard/configuracoes/entrega`);
  ok(await seen(a.getByText('Setores de entrega (bairros atendidos)')), 'setores de entrega com taxa por setor');
  ok(await a.getByLabel('Bairro 1', { exact: true }).inputValue() === 'Centro', 'setor Centro já cadastrado');
  await a.getByTestId('mapa-loja-gps').click();
  ok(await seen(a.getByTestId('mapa-loja-status').getByText('Local marcado')), 'GPS marca a loja no mapa');
  await a.getByRole('button', { name: 'Salvar localização' }).click();
  ok(await seen(a.getByText('Localização da loja salva.')), 'localização salva');
  const [loc] = await platform(tx => tx`SELECT latitude::float8 AS lat, longitude::float8 AS lng FROM stores WHERE id = ${store.id}`);
  ok(loc.lat === STORE_GPS.latitude && loc.lng === STORE_GPS.longitude, 'coordenada da loja gravada');
  await shot(a, 'localizacao-loja');

  console.log('Loja exige a localização do cliente');
  await a.goto(`${BASE}/dashboard/configuracoes/entrega`);
  await a.getByTestId('exigir-localizacao').check();
  await a.getByRole('button', { name: 'Salvar jeito de cobrar' }).click();
  ok(await seen(a.getByText('A localização do cliente é obrigatória.')), 'localização obrigatória ligada');
  const [rl] = await platform(tx => tx`SELECT require_location FROM stores WHERE id = ${store.id}`);
  ok(rl.require_location === true, 'gravado na loja');

  // Publicação é coberta pelo fluxo principal; aqui só liga a vitrine.
  await platform(tx => tx`UPDATE stores SET is_published = true WHERE id = ${store.id}`);

  console.log('Cliente marca o local da entrega no mapa');
  const c = await (await browser.newContext(phone(CLIENT_GPS))).newPage();
  await c.goto(`${BASE}/loja/${store.slug}`);
  ok(await seen(c.getByTestId('como-chegar')), 'vitrine mostra "Como chegar"');
  ok((await c.getByTestId('como-chegar').getAttribute('href'))!.includes(`${STORE_GPS.latitude},${STORE_GPS.longitude}`), '"Como chegar" aponta para a loja');
  await c.getByRole('button', { name: /^X-Burguer/ }).click();
  await c.getByRole('dialog').getByRole('button', { name: /^Adicionar/ }).click();
  await c.getByRole('button', { name: /^Refrigerante/ }).click();
  await c.getByRole('dialog').getByRole('button', { name: /^Adicionar/ }).click();
  await c.getByRole('link', { name: /Ver carrinho/ }).click();
  await entrarParaPedir(c);
  await c.getByLabel('Seu nome').fill('Joana Cliente');
  await c.getByLabel('Seu WhatsApp (com DDD)').fill('(11) 97777-6666');
  const bairro = c.getByLabel('Bairro');
  await bairro.selectOption((await bairro.locator('option', { hasText: 'Centro' }).getAttribute('value'))!);
  await c.getByLabel('Rua').fill('Rua Augusta');
  await c.getByLabel('Número').fill('500');
  ok(await seen(c.getByTestId('pedir-localizacao').getByText('(obrigatória)')), 'checkout pede a localização em destaque');
  await c.getByText('Dinheiro', { exact: true }).click();
  await c.getByRole('button', { name: /^Enviar pedido/ }).click();
  ok(await seen(c.getByText(/Envie sua localização/)), 'sem localização o pedido não sai');
  ok(await seen(c.getByText('Toque no mapa para marcar o local.')), 'mapa aparece no endereço de entrega');
  await c.getByTestId('mapa-entrega-gps').click();
  ok(await seen(c.getByTestId('mapa-entrega-status').getByText('Local marcado')), 'GPS do cliente marca o local');
  ok(await seen(c.getByTestId('localizacao-ok')), 'confirma a localização marcada');
  ok(await seen(c.getByTestId('total').getByText('R$ 36,00')), 'total: 25 + 6 + entrega 5 = 36,00');
  ok(await c.evaluate(() => document.documentElement.scrollWidth) <= 390, 'checkout com mapa cabe no celular');
  await shot(c, 'checkout-mapa');
  await c.getByText('Dinheiro', { exact: true }).click();
  await c.getByRole('button', { name: /^Enviar pedido/ }).click();
  await c.waitForURL('**/pedido/**?novo=1', { timeout: 20000 });
  const [o] = await platform(tx => tx`SELECT id, number, customer_lat::float8 AS lat, customer_lng::float8 AS lng FROM orders WHERE store_id = ${store.id}`);
  ok(o.lat === CLIENT_GPS.latitude && o.lng === CLIENT_GPS.longitude, 'ponto do cliente gravado no pedido');

  console.log('Loja vê o ponto no pedido e no módulo Entregas');
  await a.goto(`${BASE}/dashboard/pedidos/${o.id}`);
  ok((await a.getByTestId('ver-no-mapa').getAttribute('href'))!.includes(`${CLIENT_GPS.latitude},${CLIENT_GPS.longitude}`), 'pedido tem "Ver localização no mapa"');
  await a.goto(`${BASE}/dashboard/entregas`);
  const list = a.getByTestId('lista-entregas');
  ok(await seen(list.getByText(`Pedido #${o.number}`)), 'entrega aparece em andamento');
  ok(await seen(list.getByText('Rua Augusta, 500')), 'com o endereço');
  ok((await list.getByTestId('entrega-mapa').getAttribute('href'))!.includes(`${CLIENT_GPS.latitude},${CLIENT_GPS.longitude}`), 'botão abre o ponto marcado no mapa');
  ok((await list.getByTestId('entrega-waze').getAttribute('href'))!.includes(`ll=${CLIENT_GPS.latitude},${CLIENT_GPS.longitude}`), 'botão de rota no Waze');
  const msg = decodeURIComponent((await list.getByTestId('entrega-motoboy').getAttribute('href'))!.split('text=')[1]);
  ok(msg.includes(`Entrega do pedido #${o.number}`) && msg.includes('Rua Augusta, 500') && msg.includes('Cobrar *R$') && msg.includes('waze.com'), 'mensagem pronta para o entregador (endereço, rota, quanto cobrar)');
  ok(await seen(a.getByTestId('tabela-setores').getByText('Centro')), 'tabela de setores com a taxa');
  ok(await a.evaluate(() => document.documentElement.scrollWidth) <= 390, 'Entregas cabe no celular');
  await shot(a, 'modulo-entregas');
  await list.getByRole('button', { name: 'Confirmar pedido' }).click();
  ok(await seen(list.getByRole('button', { name: 'Começar preparo' })), 'avança o pedido pela tela de Entregas');

  console.log('Outra loja não vê estas entregas');
  const { page: b } = await signupWithStore(browser, 'entregas-b');
  await b.goto(`${BASE}/dashboard/entregas`);
  ok(await seen(b.getByText('Nenhuma entrega em andamento.')), 'loja B não vê a entrega da loja A');

  console.log('\nE2E entregas: tudo certo.');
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


/** Pedido pela vitrine exige conta de cliente: cria a conta (com aceite dos termos) quando a loja pede, e volta ao finalizar. */
async function entrarParaPedir(p: import('playwright').Page) {
  // Espera a tela de verdade (a navegação do Next pode mostrar /finalizar antes do redirecionamento).
  const criar = p.getByRole('link', { name: 'Criar conta', exact: true });
  await criar.or(p.getByRole('heading', { name: 'Seus dados' })).or(p.getByText('Seu carrinho está vazio')).first().waitFor({ timeout: 20000 });
  if (await criar.isVisible()) {
    await criar.click();
    await p.waitForURL('**/conta/criar**');
    await p.getByLabel('Seu nome').fill('Cliente Teste');
    await p.getByLabel('E-mail').fill(`cliente-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@cliente.test`);
    await p.getByLabel('WhatsApp (com DDD)').fill('11966665555');
    await p.getByLabel('Senha', { exact: true }).fill('senha-cliente-123');
    await p.getByLabel('Confirme a senha').fill('senha-cliente-123');
    await p.getByRole('checkbox', { name: /li e aceito os termos de uso do cliente/ }).check();
    await p.getByRole('button', { name: 'Criar conta e continuar' }).click();
  }
  await p.waitForURL('**/finalizar');
}
