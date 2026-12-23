/**
 * Painel do administrador no navegador (celular): visão geral com vendas, ficha completa da loja
 * (pedidos e clientes com auditoria), entrar no painel da loja como proprietário e sair, pedidos e
 * clientes de todas as lojas, financeiro e configurações (sem mostrar segredos).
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
const shot = async (p: Page, n: string) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/admin-${String(++step).padStart(2, '0')}-${n}.png`, fullPage: true }); };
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

await sql`DELETE FROM rate_limits`;
const browser = await chromium.launch();
try {
  const { store, name } = await ownerWithStore(browser, 'admloja');
  await seed(store);
  const c = await (await browser.newContext(phone)).newPage();
  await customerOrder(c, store.slug);

  console.log('Administrador entra');
  const adm = await (await browser.newContext(phone)).newPage();
  const emailAdm = await signup(adm, 'admsupremo');
  await platform(tx => tx`UPDATE users SET platform_role = 'superadmin' WHERE email = ${emailAdm}`);
  await adm.goto(`${BASE}/admin`);
  await adm.waitForURL('**/admin/mfa');
  const secret = (await adm.locator('code').innerText()).trim();
  await adm.getByLabel('Código de 6 dígitos').fill(totp(secret));
  await adm.getByRole('button', { name: 'Verificar' }).click();
  await adm.waitForURL(`${BASE}/admin`);
  ok(await seen(adm.getByTestId('vendas-plataforma').getByText('Vendas hoje')), 'visão geral mostra as vendas das lojas');
  ok(await seen(adm.getByText('Quem mais vendeu no mês')), 'ranking das lojas');
  await shot(adm, 'visao-geral');
  await adm.getByRole('button', { name: /menu/i }).first().click().catch(() => {});
  for (const item of ['Pedidos', 'Clientes', 'Financeiro', 'Configurações']) ok(await adm.locator(`a[href="/admin/${{ Pedidos: 'pedidos', Clientes: 'clientes', Financeiro: 'financeiro', 'Configurações': 'configuracoes' }[item]}"]`).count() > 0, `menu tem "${item}" liberado`);
  ok(!(await adm.getByText('FASE 2').count()) && !(await adm.getByText('FASE 4').count()), 'nenhum item bloqueado no menu do admin');

  console.log('Ficha da loja');
  await adm.goto(`${BASE}/admin/estabelecimentos?q=${store.slug}`);
  await adm.getByTestId('lista-estabelecimentos').getByRole('link', { name: new RegExp(name) }).click();
  await adm.waitForURL(`**/admin/estabelecimentos/${store.tenant_id}`);
  const ficha = adm.getByTestId(`ficha-loja-${store.slug}`);
  ok(await seen(ficha.getByText('publicada')) && await seen(ficha.getByText(/1 produto/)), 'ficha mostra a loja, publicação e cardápio');
  ok(await seen(adm.getByText(/Proprietário/)) && await seen(adm.getByText('Pessoa admloja', { exact: true })), 'ficha mostra o proprietário');
  await shot(adm, 'ficha');
  await adm.getByRole('link', { name: 'Pedidos', exact: true }).last().click();
  ok(await seen(adm.getByTestId('lista-pedidos-admin').getByText(/Maria Cliente · \(11\) 98888-7777/)), 'pedidos com nome e telefone do cliente');
  await adm.getByRole('link', { name: 'Clientes', exact: true }).last().click();
  ok(await seen(adm.getByTestId('ficha-clientes').getByText('Maria Cliente')), 'clientes da loja');
  const [{ n: viu }] = await platform(tx => tx`SELECT count(*)::int AS n FROM audit_logs WHERE tenant_id = ${store.tenant_id} AND action IN ('admin.viu_pedidos', 'admin.viu_clientes')`);
  ok(viu >= 2, 'abrir pedidos e clientes fica registrado na auditoria');
  await adm.getByRole('link', { name: 'Cardápio', exact: true }).last().click();
  ok(await seen(adm.getByText('Combo')), 'cardápio da loja');

  console.log('Entrar no painel da loja');
  await adm.getByRole('link', { name: 'Resumo', exact: true }).last().click();
  await adm.getByTestId('entrar-painel').getByRole('button', { name: 'Entrar no painel da loja' }).click();
  await adm.waitForURL(`${BASE}/dashboard`);
  ok(await seen(adm.getByTestId('modo-suporte').getByText(/Modo administrador/)), 'faixa do modo administrador');
  ok(await seen(adm.getByText(name).first()), 'painel aberto na loja do cliente');
  ok(!(await seen(adm.getByText('Confirme seu e-mail para publicar o cardápio.'), 1500)), 'aviso de e-mail do dono não aparece para o administrador');
  await shot(adm, 'modo-suporte');
  await adm.goto(`${BASE}/dashboard/configuracoes`);
  ok(!adm.url().includes('/onboarding') && await seen(adm.getByTestId('modo-suporte')), 'configurações da loja abrem para o administrador');
  await adm.getByTestId('modo-suporte').getByRole('button', { name: 'Sair e voltar ao admin' }).click();
  await adm.waitForURL(`**/admin/estabelecimentos/${store.tenant_id}`);
  ok(true, 'saiu e voltou para a ficha');
  await adm.getByRole('link', { name: 'Histórico', exact: true }).last().click();
  ok(await seen(adm.getByText('suporte.entrou_no_painel')) && await seen(adm.getByText('suporte.saiu_do_painel')), 'histórico registra entrada e saída');

  console.log('Pedidos, clientes, financeiro e configurações');
  await adm.goto(`${BASE}/admin/pedidos?q=${store.slug}`);
  ok(await seen(adm.getByTestId('lista-pedidos-admin').getByText(name)), 'pedidos de todas as lojas com busca');
  await shot(adm, 'pedidos');
  await adm.goto(`${BASE}/admin/clientes?q=98888`);
  ok(await seen(adm.getByTestId('lista-clientes-admin').getByText('Maria Cliente').first()), 'clientes de todas as lojas');
  await adm.goto(`${BASE}/admin/financeiro`);
  ok(await seen(adm.getByTestId('financeiro-meses')), 'financeiro por mês');
  ok(await seen(adm.getByTestId('custo-ia').getByText('Custo da IA do WhatsApp (este mês)')), 'custo da IA do mês no financeiro');
  await shot(adm, 'financeiro');
  await adm.goto(`${BASE}/admin/configuracoes`);
  ok(await seen(adm.getByTestId('integracoes').getByText(/Confirmação de e-mail/)), 'integrações listadas');
  const html = await adm.content();
  ok(!html.includes('chave-de-') && !html.includes('wal_plataforma_e2e'), 'nenhum segredo aparece na tela');
  const form = adm.getByTestId('form-marca');
  const original = await form.getByLabel('WhatsApp de suporte').inputValue();
  await form.getByLabel('WhatsApp de suporte').fill('(11) 97777-1234');
  await form.getByRole('button', { name: 'Salvar' }).click();
  ok(await seen(adm.getByText('Configurações salvas.')), 'configurações salvas');
  await shot(adm, 'configuracoes');
  await adm.goto(`${BASE}/`);
  ok(await adm.locator('a[href="https://wa.me/5511977771234"]').count() > 0, 'site mostra o WhatsApp de suporte novo');
  await adm.goto(`${BASE}/admin/configuracoes`);
  await adm.getByTestId('form-marca').getByLabel('WhatsApp de suporte').fill(original);
  await adm.getByTestId('form-marca').getByRole('button', { name: 'Salvar' }).click();
  await adm.getByText('Configurações salvas.').waitFor();
  console.log('\nPainel do administrador: todos os passos passaram.');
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
