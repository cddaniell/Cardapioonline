/**
 * Zonas de entrega no mapa, no navegador: o dono desenha uma área e cria um raio a partir da loja,
 * testa um ponto e liga a cobrança por zona; o cliente marca o endereço e a taxa sai da zona certa;
 * fora de todas as zonas o pedido não sai.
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
const shot = async (p: Page, n: string) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/zonas-${String(++step).padStart(2, '0')}-${n}.png`, fullPage: true }); };
const seen = (l: ReturnType<Page['getByText']>, timeout = 10000) => l.first().waitFor({ timeout }).then(() => true, () => false);
const STORE_GPS = { latitude: -23.561414, longitude: -46.655881 };
const NEAR_GPS = { latitude: -23.563210, longitude: -46.654250 };   // ~250 m da loja
const FAR_GPS = { latitude: -23.700000, longitude: -46.655881 };    // ~15 km da loja
const phone = (gps: { latitude: number; longitude: number }) => ({ ...devices['iPhone 13'], locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', geolocation: gps, permissions: ['geolocation'] });
const desktop = { viewport: { width: 1280, height: 900 }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', geolocation: STORE_GPS, permissions: ['geolocation'] };

async function signupWithStore(browser: Browser, label: string) {
  const page = await (await browser.newContext(desktop)).newPage();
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

async function customerCheckout(browser: Browser, slug: string, gps: { latitude: number; longitude: number }) {
  const c = await (await browser.newContext(phone(gps))).newPage();
  await c.goto(`${BASE}/loja/${slug}`);
  await c.getByRole('button', { name: /^X-Burguer/ }).click();
  await c.getByRole('dialog').getByRole('button', { name: /^Adicionar/ }).click();
  await c.getByRole('link', { name: /Ver carrinho/ }).click();
  await entrarParaPedir(c);
  await c.getByLabel('Seu nome').fill('Joana Cliente');
  await c.getByLabel('Seu WhatsApp (com DDD)').fill('(11) 97777-6666');
  return c;
}

await sql`DELETE FROM rate_limits`;
const browser = await chromium.launch();
try {
  const { page: a, store } = await signupWithStore(browser, 'zonas');

  console.log('Dono marca a loja e desenha as zonas');
  await a.goto(`${BASE}/dashboard/configuracoes/entrega`);
  await a.getByTestId('mapa-loja-gps').click();
  await a.getByRole('button', { name: 'Salvar localização' }).click();
  ok(await seen(a.getByText('Localização da loja salva.')), 'loja marcada no mapa');
  await a.reload();

  await a.getByLabel('Por zona no mapa').check();
  await a.getByRole('button', { name: 'Salvar jeito de cobrar' }).click();
  ok(await seen(a.getByText('Crie pelo menos uma zona no mapa')), 'não liga o modo mapa sem nenhuma zona');

  await a.getByRole('button', { name: 'Nova zona' }).click();
  const form = a.getByTestId('form-zona');
  await form.getByLabel('Desenhar a área no mapa').check();
  await a.getByTestId('mapa-zonas').scrollIntoViewIfNeeded();
  const box = (await a.getByTestId('mapa-zonas').boundingBox())!;
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  for (const [dx, dy] of [[-120, -120], [120, -120], [120, 120], [-120, 120]]) await a.mouse.click(cx + dx, cy + dy);
  await shot(a, 'pontos');
  ok(await seen(a.getByText('(4 pontos)')), 'quatro pontos desenhados em volta da loja');
  await form.getByLabel('Nome da zona').fill('Jardins');
  await form.getByLabel('Taxa (R$)').fill('7,00');
  await form.getByLabel('Tempo (min)').fill('35');
  await shot(a, 'desenhando-zona');
  await form.getByRole('button', { name: 'Criar zona' }).click();
  ok(await seen(a.getByText('Zona "Jardins" criada.')), 'zona desenhada criada');

  await a.getByRole('button', { name: 'Nova zona' }).click();
  ok(await form.getByLabel('Raio a partir da loja').isChecked(), 'com a loja marcada, a zona nova começa como raio');
  await form.getByLabel('Nome da zona').fill('Até 5 km');
  await form.getByLabel('Raio em km').fill('5');
  await form.getByLabel('Taxa (R$)').fill('12,00');
  await form.getByRole('button', { name: 'Criar zona' }).click();
  ok(await seen(a.getByText('Zona "Até 5 km" criada.')), 'zona por raio criada');
  ok(await seen(a.getByTestId('lista-zonas').getByText('Raio de 5 km')), 'lista mostra as zonas');

  await a.getByTestId('mapa-zonas').scrollIntoViewIfNeeded();
  const box2 = (await a.getByTestId('mapa-zonas').boundingBox())!;
  await a.mouse.click(box2.x + box2.width / 2 + 10, box2.y + box2.height / 2 + 10);
  ok(await seen(a.getByTestId('teste-zona').getByText('zona Jardins')), 'testar um ponto: perto da loja cai na zona menor (Jardins)');

  await a.getByLabel('Por zona no mapa').check();
  await a.getByRole('button', { name: 'Salvar jeito de cobrar' }).click();
  ok(await seen(a.getByText('Pronto: a taxa agora sai da zona no mapa.')), 'entrega passa a ser cobrada por zona');
  await shot(a, 'zonas');
  const zs = await platform(tx => tx`SELECT name, zone_kind, radius_m, fee_cents, jsonb_array_length(polygon) AS pts FROM delivery_areas WHERE store_id = ${store.id} AND zone_kind <> 'bairro' ORDER BY name`);
  ok(zs.length === 2 && zs[0].name === 'Até 5 km' && zs[0].radius_m === 5000 && zs[1].pts === 4 && zs[1].fee_cents === 700, 'zonas gravadas (raio em metros, 4 pontos, taxa em centavos)');

  await platform(tx => tx`UPDATE stores SET is_published = true WHERE id = ${store.id}`);

  console.log('Cliente perto da loja: zona Jardins');
  const c = await customerCheckout(browser, store.slug, NEAR_GPS);
  ok(!(await c.getByLabel('Bairro').count()), 'sem lista de bairros no modo mapa');
  await c.getByTestId('mapa-entrega-gps').click();
  ok(await seen(c.getByTestId('zona-entrega').getByText('Zona Jardins: entrega R$ 7,00 · 35 min')), 'zona descoberta pelo ponto do cliente');
  ok(await seen(c.getByTestId('total').getByText('R$ 32,00')), 'total: 25 + entrega 7 = 32,00');
  await c.getByLabel('Rua').fill('Rua Augusta');
  await c.getByLabel('Número').fill('500');
  await c.getByText('Dinheiro', { exact: true }).click();
  await shot(c, 'checkout-zona');
  await c.getByRole('button', { name: /^Enviar pedido/ }).click();
  await c.waitForURL('**/pedido/**?novo=1', { timeout: 20000 });
  const [o] = await platform(tx => tx`SELECT area_name, delivery_fee_cents, eta_minutes FROM orders WHERE store_id = ${store.id}`);
  ok(o.area_name === 'Jardins' && o.delivery_fee_cents === 700 && o.eta_minutes === 35, 'pedido gravado com a zona, a taxa e o tempo certos');

  console.log('Cliente longe: fora da área');
  const far = await customerCheckout(browser, store.slug, FAR_GPS);
  await far.getByTestId('mapa-entrega-gps').click();
  ok(await seen(far.getByTestId('zona-entrega').getByText('Fora da área de entrega')), 'endereço fora de todas as zonas');
  await far.getByLabel('Rua').fill('Rua Longe');
  await far.getByLabel('Número').fill('1');
  await far.getByRole('button', { name: /^Enviar pedido/ }).click();
  ok(await seen(far.getByRole('alert').getByText(/fora da área de entrega/)), 'não deixa enviar fora da área');

  console.log('\nE2E zonas de entrega: tudo certo.');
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
