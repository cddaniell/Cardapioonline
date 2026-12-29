/**
 * Etapa 7 no navegador: primeiros passos com progresso, pedido de teste (toca, imprime, conclui, sem taxa
 * e fora das vendas), cartaz com QR Code, pedido de privacidade do cliente atendido pela loja (dados
 * apagados), loja de demonstração ligada pelo superadministrador e funil de ativação.
 */
import { chromium, devices, type Browser, type Page } from 'playwright';
import postgres from 'postgres';
import { totp } from '../../src/server/auth/totp';

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:3100';
const SHOTS = process.env.E2E_SCREENSHOTS;
const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
const platform = <T,>(fn: (tx: postgres.TransactionSql) => Promise<T>) => sql.begin(async tx => { await tx`SELECT set_config('app.scope', 'platform', true)`; return fn(tx); }) as Promise<T>;
const run = Date.now().toString(36);
function ok(c: unknown, m: string): asserts c { if (!c) throw new Error('FALHOU: ' + m); console.log('  ✓ ' + m); }
let step = 0;
const shot = async (p: Page, n: string) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/primeiras-${String(++step).padStart(2, '0')}-${n}.png`, fullPage: true }); };
const seen = (l: ReturnType<Page['getByText']>, timeout = 10000) => l.filter({ visible: true }).first().waitFor({ timeout }).then(() => true, () => false);
const phone = { ...devices['iPhone 13'], locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' };

async function signup(page: Page, label: string) {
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
  return `${label}-${run}@exemplo.test`;
}

async function ownerWithStore(browser: Browser, label: string) {
  const page = await (await browser.newContext(phone)).newPage();
  const email = await signup(page, label);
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
  await platform(tx => tx`UPDATE users SET email_verified_at = now() WHERE email = ${email}`);
  const [s] = await platform(tx => tx`SELECT id, slug, tenant_id FROM stores WHERE name = ${`Lanchonete ${label} ${run}`}`);
  return { page, store: s as { id: string; slug: string; tenant_id: string }, name: `Lanchonete ${label} ${run}` };
}

/** Um produto (Combo R$ 40,00), entrega no Centro (R$ 5,00) e loja publicada. */
async function seed(s: { id: string; tenant_id: string }) {
  await platform(async tx => {
    const T = s.tenant_id, S = s.id;
    // A loja nasce com o cardápio inicial (X-Burguer, refrigerante, setor Centro); este teste monta o próprio.
    await tx`DELETE FROM products WHERE store_id = ${S}`; await tx`DELETE FROM menu_categories WHERE store_id = ${S}`; await tx`DELETE FROM delivery_areas WHERE store_id = ${S}`;
    await tx`INSERT INTO delivery_areas (tenant_id, store_id, name, fee_cents, min_order_cents, eta_minutes) VALUES (${T}, ${S}, 'Centro', 500, 0, 40)`;
    const [cat] = await tx`INSERT INTO menu_categories (tenant_id, store_id, name, position) VALUES (${T}, ${S}, 'Lanches', 1) RETURNING id`;
    await tx`INSERT INTO products (tenant_id, store_id, category_id, name, price_cents, position) VALUES (${T}, ${S}, ${cat.id}, 'Combo', 4000, 1)`;
    await tx`UPDATE stores SET is_published = true WHERE id = ${S}`;
  });
}

async function customerOrder(c: Page, slug: string) {
  await c.goto(`${BASE}/loja/${slug}`);
  await c.getByRole('button', { name: /^Combo/ }).click();
  await c.getByRole('dialog').getByRole('button', { name: /^Adicionar/ }).click();
  await c.getByRole('link', { name: /Ver carrinho/ }).click();
  await entrarParaPedir(c);
  await c.getByLabel('Seu nome').fill('Maria Cliente');
  await c.getByLabel('Seu WhatsApp (com DDD)').fill('(11) 98888-7777');
  const bairro = c.getByLabel('Bairro');
  await bairro.selectOption((await bairro.locator('option', { hasText: 'Centro' }).getAttribute('value'))!);
  await c.getByLabel('Rua').fill('Rua das Flores');
  await c.getByLabel('Número').fill('123');
  await c.getByText('Pix', { exact: true }).click();
  await c.getByRole('button', { name: /^Enviar pedido/ }).click();
  await c.waitForURL('**/pedido/**?novo=1', { timeout: 20000 });
}

async function conclude(a: Page, number: number, steps: string[]) {
  await a.goto(`${BASE}/dashboard/pedidos`);
  const card = a.getByTestId(`pedido-${number}`);
  for (const [i, button] of steps.entries()) {
    await card.getByRole('button', { name: button }).click();
    if (steps[i + 1]) await card.getByRole('button', { name: steps[i + 1] }).waitFor();
  }
  // No quadro, o pedido concluído vai para a coluna "Concluído" sem botões de etapa.
  await card.getByRole('button', { name: steps.at(-1)! }).waitFor({ state: 'detached' });
}

await sql`DELETE FROM rate_limits`;
const browser = await chromium.launch();
try {
  const { page: a, store, name } = await ownerWithStore(browser, 'primeiras');

  console.log('Primeiros passos com progresso');
  const passos = a.getByTestId('primeiros-passos');
  ok(await seen(passos.getByText('Pedido de teste feito')), 'lista mostra o passo do pedido de teste');
  const before = Number((await a.getByTestId('progresso').innerText()).replace('%', ''));
  ok(before < 50, `loja recém-criada começa com pouco progresso (${before}%)`);
  ok(await seen(a.getByRole('link', { name: 'Imprimir cartaz com QR Code' })), 'link do cartaz no painel');
  await shot(a, 'primeiros-passos');

  await seed(store);
  console.log('Pedido de teste');
  const firstPoll = a.waitForResponse(r => r.url().includes('/pedidos/pulso'));
  await a.goto(`${BASE}/dashboard/pedidos`);
  await firstPoll;
  await a.getByRole('button', { name: 'Fazer pedido de teste' }).click();
  ok(await seen(a.getByText(/Pedido de teste #1 criado/)), 'pedido de teste criado');
  const card = a.getByTestId('pedido-1');
  ok(await seen(card.getByText('Teste', { exact: true })) && await seen(card.getByText('Cliente de teste')), 'aparece na lista com o selo Teste');
  ok(await seen(a.getByText('Pedido novo! #1'), 20000), 'aviso de pedido novo aparece (o som toca)');
  await shot(a, 'pedido-teste-lista');
  await card.getByRole('link').first().click();
  ok(await seen(a.getByTestId('selo-teste')), 'detalhe mostra "Pedido de teste"');
  const printUrl = await a.getByRole('link', { name: /Imprimir/ }).first().getAttribute('href');
  const pr = await (await browser.newContext()).newPage();
  await pr.addInitScript(() => { window.print = () => {}; });
  await pr.context().addCookies(await a.context().cookies());
  await pr.goto(`${BASE}${printUrl}`);
  ok(await seen(pr.getByText('*** PEDIDO DE TESTE ***')), 'comanda impressa marca o pedido de teste');
  await pr.close();
  await conclude(a, 1, ['Confirmar pedido', 'Começar preparo', 'Pronto para retirar', 'Concluir']);
  const [{ n: fees }] = await platform(tx => tx`SELECT count(*)::int AS n FROM order_platform_fees WHERE store_id = ${store.id}`);
  ok(fees === 0, 'pedido de teste concluído não gera taxa');
  await a.goto(`${BASE}/dashboard`);
  ok(await seen(a.getByTestId('vendas-hoje').getByText('R$ 0,00')), 'vendas de hoje continuam em R$ 0,00');
  const after = Number((await a.getByTestId('progresso').innerText()).replace('%', ''));
  ok(after > before, `progresso subiu para ${after}%`);
  ok(await passos.getByText('Pedido de teste feito').evaluate(e => e.className.includes('line-through')), 'passo "pedido de teste" marcado');
  await shot(a, 'primeiros-passos-depois');

  console.log('Cartaz com QR Code');
  const desk = await (await browser.newContext({ locale: 'pt-BR' })).newPage();
  await desk.context().addCookies(await a.context().cookies());
  await desk.goto(`${BASE}/imprimir/cartaz`);
  const poster = desk.getByTestId('cartaz');
  ok(await seen(poster.getByRole('heading', { name })) && (await poster.locator('svg').count()) === 1, 'cartaz A4 com nome e QR Code');
  ok(await seen(poster.getByText(`/loja/${store.slug}`)) && await seen(poster.getByText('WhatsApp: (11) 97777-6666')), 'cartaz mostra endereço e WhatsApp');
  await shot(desk, 'cartaz-a4');
  await desk.getByRole('link', { name: 'Usar tamanho A5' }).click();
  await desk.waitForURL('**tamanho=a5');
  ok(await seen(desk.getByTestId('cartaz')), 'cartaz A5');
  await desk.close();

  console.log('Cliente pede para apagar os dados');
  const c = await (await browser.newContext(phone)).newPage();
  await customerOrder(c, store.slug);
  await conclude(a, 2, ['Confirmar pedido', 'Começar preparo', 'Saiu para entrega', 'Concluir']);
  await c.goto(`${BASE}/loja/${store.slug}`);
  await c.getByRole('link', { name: 'Seus dados e privacidade' }).click();
  await c.waitForURL(`**/loja/${store.slug}/privacidade`);
  await shot(c, 'privacidade-form');
  await c.getByRole('button', { name: 'Enviar pedido' }).click();
  ok(await seen(c.getByText('Informe seu nome.')), 'formulário vazio mostra o erro');
  await c.getByText('Apagar meus dados').click();
  await c.getByLabel('Seu nome').fill('Maria Cliente');
  await c.getByLabel(/Telefone usado nos pedidos/).fill('(11) 98888-7777');
  await c.getByRole('button', { name: 'Enviar pedido' }).click();
  const box = c.getByTestId('protocolo-privacidade');
  ok(await seen(box), 'cliente recebe o protocolo');
  const protocol = (await box.locator('strong').innerText()).trim();
  ok(/^[A-Z0-9]{8}$/.test(protocol), `protocolo ${protocol}`);
  await shot(c, 'privacidade-protocolo');

  console.log('Loja atende e apaga');
  await a.goto(`${BASE}/dashboard`);
  ok(await seen(a.getByText(/1 cliente pediu para ver ou apagar/)), 'painel avisa da solicitação pendente');
  await a.getByRole('link', { name: 'Ver solicitações' }).click();
  const req = a.getByTestId(`privacidade-${protocol}`);
  ok(await seen(req.getByText('faltam 15 dias', { exact: false })), 'prazo de 15 dias');
  ok(await seen(req.getByTestId('resumo-dados').getByText(/1 pedido, .*total R\$\s45,00/)), 'resumo do que a loja tem do cliente');
  ok(await seen(req.getByRole('link', { name: 'Falar pelo WhatsApp' })), 'botão para confirmar pelo WhatsApp');
  await shot(a, 'privacidade-loja');
  await req.getByRole('button', { name: 'Apagar os dados desta pessoa' }).click();
  ok(await req.getByRole('checkbox').evaluate(e => !(e as HTMLInputElement).validity.valid), 'exige marcar a confirmação');
  await req.getByRole('checkbox').check();
  await req.getByRole('button', { name: 'Apagar os dados desta pessoa' }).click();
  ok(await seen(req.getByText(/Dados apagados de 1 pedido/)), 'dados apagados de 1 pedido');
  const [o] = await platform(tx => tx`SELECT customer_name, customer_phone, street, total_cents FROM orders WHERE store_id = ${store.id} AND number = 2`);
  ok(o.customer_name === 'Cliente removido' && o.customer_phone === '0000000000' && o.street === 'removido' && o.total_cents === 4500, 'pedido anonimizado, valor mantido');
  await shot(a, 'privacidade-atendida');

  console.log('Loja de demonstração e funil (superadministrador)');
  const { store: demo, name: demoName } = await ownerWithStore(browser, 'demo');
  await seed(demo);
  const adm = await (await browser.newContext()).newPage();
  const emailAdm = await signup(adm, 'primeiras-adm');
  await platform(tx => tx`UPDATE users SET platform_role = 'superadmin' WHERE email = ${emailAdm}`);
  await adm.goto(`${BASE}/admin`);
  await adm.waitForURL('**/admin/mfa');
  const secret = (await adm.locator('code').innerText()).trim();
  await adm.getByLabel('Código de 6 dígitos').fill(totp(secret));
  await adm.getByRole('button', { name: 'Verificar' }).click();
  await adm.waitForURL(`${BASE}/admin`);
  ok(await seen(adm.getByTestId('funil-admin').getByText('Com pedido real')), 'visão geral do admin mostra o funil');
  await adm.goto(`${BASE}/admin/estabelecimentos?q=${demo.slug}`);
  await adm.getByRole('button', { name: `Marcar /loja/${demo.slug} como demonstração` }).click();
  ok(await seen(adm.getByText('Loja marcada como demonstração.')), 'loja marcada como demonstração');
  await shot(adm, 'admin-demonstracao');
  const v = await (await browser.newContext(phone)).newPage();
  await v.goto(`${BASE}/loja/${demo.slug}`);
  ok(await seen(v.getByTestId('aviso-demonstracao')), 'vitrine avisa que é demonstração');
  ok(await v.locator('meta[name="robots"]').getAttribute('content').then(x => x?.includes('noindex')), 'demonstração fora do Google');
  await v.getByRole('button', { name: /^Combo/ }).click();
  ok(await seen(v.getByRole('dialog').getByText('Cardápio de demonstração: ele não recebe pedidos.')), 'produto não pode ser adicionado');
  await shot(v, 'vitrine-demonstracao');
  await v.goto(`${BASE}/`);
  ok(await seen(v.getByRole('link', { name: 'Ver um cardápio de exemplo' })), 'site mostra o link do cardápio de exemplo');

  await adm.goto(`${BASE}/admin/ativacao`);
  ok(await seen(adm.getByTestId('funil').getByText('Primeiro pedido real')), 'funil de ativação');
  ok(await seen(adm.getByTestId('lojas-paradas')) || await seen(adm.getByText('Nenhuma loja parada')), 'lista de lojas paradas');
  ok(!(await adm.getByTestId('lojas-paradas').getByText(`/loja/${store.slug}`).count()), 'loja que vendeu hoje não aparece como parada');
  ok(!(await adm.getByTestId('lojas-paradas').getByText(`/loja/${demo.slug}`).count()), 'loja de demonstração fica fora das lojas paradas');
  await shot(adm, 'admin-ativacao');

  // Desliga a demonstração para não afetar outros testes.
  await adm.goto(`${BASE}/admin/estabelecimentos?q=${demo.slug}`);
  await adm.getByRole('button', { name: `Desmarcar /loja/${demo.slug} como demonstração` }).click();
  ok(await seen(adm.getByText('Loja voltou a receber pedidos.')), `${demoName} voltou a receber pedidos`);
  console.log('\nPrimeiras lojas: todos os passos passaram.');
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
