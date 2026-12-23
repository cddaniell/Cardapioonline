/**
 * Edição de pedido no navegador: o cliente pede pela vitrine; a loja acrescenta um item com o seletor do PDV,
 * aumenta a quantidade, dá desconto com motivo e troca o pagamento. O total e o histórico mudam na hora,
 * o cliente vê o pedido atualizado e uma segunda tela desatualizada é recusada em vez de salvar por cima.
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
const shot = async (p: Page, n: string) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/editar-${String(++step).padStart(2, '0')}-${n}.png`, fullPage: true }); };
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

async function seedMenu(s: { id: string; tenant_id: string }) {
  await platform(async tx => {
    const T = s.tenant_id, S = s.id;
    await tx`DELETE FROM products WHERE store_id = ${S}`; await tx`DELETE FROM menu_categories WHERE store_id = ${S}`; await tx`DELETE FROM delivery_areas WHERE store_id = ${S}`;
    await tx`INSERT INTO delivery_areas (tenant_id, store_id, name, fee_cents, min_order_cents, eta_minutes) VALUES (${T}, ${S}, 'Centro', 500, 0, 40)`;
    const [cat] = await tx`INSERT INTO menu_categories (tenant_id, store_id, name, position) VALUES (${T}, ${S}, 'Lanches', 1) RETURNING id`;
    await tx`INSERT INTO products (tenant_id, store_id, category_id, name, price_cents, position) VALUES (${T}, ${S}, ${cat.id}, 'X-Burguer', 2000, 1)`;
    await tx`INSERT INTO products (tenant_id, store_id, category_id, name, price_cents, position) VALUES (${T}, ${S}, ${cat.id}, 'Refrigerante', 600, 2)`;
    await tx`UPDATE stores SET is_published = true WHERE id = ${S}`;
  });
}

/** Cliente pede 1 X-Burguer para entrega (20 + 5), em dinheiro com troco para 50. */
async function customerOrder(c: Page, slug: string) {
  await c.goto(`${BASE}/loja/${slug}`);
  await c.getByRole('button', { name: /^X-Burguer/ }).click();
  await c.getByRole('dialog').getByRole('button', { name: /^Adicionar/ }).click();
  await c.getByRole('link', { name: /Ver carrinho/ }).click();
  await entrarParaPedir(c);
  await c.getByLabel('Seu nome').fill('Maria Cliente');
  await c.getByLabel('Seu WhatsApp (com DDD)').fill('(11) 98888-7777');
  const bairro = c.getByLabel('Bairro');
  await bairro.selectOption((await bairro.locator('option', { hasText: 'Centro' }).getAttribute('value'))!);
  await c.getByLabel('Rua').fill('Rua das Flores');
  await c.getByLabel('Número').fill('123');
  await c.getByText('Dinheiro', { exact: true }).click();
  await c.getByText('Vou precisar de troco').click();
  await c.getByLabel('Troco para quanto?').fill('50');
  await c.getByRole('button', { name: /^Enviar pedido/ }).click();
  await c.waitForURL('**/pedido/**?novo=1', { timeout: 20000 });
  return c.url().replace('?novo=1', '');
}

const total = async (p: Page) => (await p.getByTestId('total-pedido').textContent())?.replace(/\s/g, ' ');
const openSection = (p: Page, title: string) => p.getByTestId('editar-pedido').locator('summary', { hasText: title }).click();

await sql`DELETE FROM rate_limits`;
const browser = await chromium.launch();
try {
  const { ctx, page: a, store } = await signupWithStore(browser, 'editar');
  await seedMenu(store);
  const customer = await (await browser.newContext(phone)).newPage();
  const trackUrl = await customerOrder(customer, store.slug);
  const [order] = await platform(tx => tx`SELECT id, number FROM orders WHERE store_id = ${store.id}`);
  ok(order, 'cliente fez o pedido pela vitrine');

  await a.goto(`${BASE}/dashboard/pedidos/${order.id}`);
  ok(await seen(a.getByRole('heading', { name: 'Alterar pedido' })), 'pedido em andamento mostra "Alterar pedido"');
  ok((await total(a))?.includes('25,00'), 'total inicial R$ 25,00');
  // Uma segunda tela aberta agora fica com a versão antiga do pedido.
  const b = await ctx.newPage();
  await b.goto(`${BASE}/dashboard/pedidos/${order.id}`);

  // Acrescentar 1 refrigerante com o seletor do PDV
  await openSection(a, 'Adicionar itens');
  await a.getByTestId('produtos-pdv').getByRole('button', { name: /^Refrigerante/ }).click();
  await a.getByRole('button', { name: /Adicionar ao pedido · R\$\s6,00/ }).click();
  ok(await seen(a.getByText(/Adicionado: 1x Refrigerante/)), 'acrescentou o refrigerante');
  await a.getByTestId('item-pedido').filter({ hasText: 'Refrigerante' }).waitFor();
  ok((await total(a))?.includes('31,00'), 'total foi para R$ 31,00');
  await shot(a, 'item-acrescentado');

  // + no X-Burguer
  await a.getByRole('button', { name: 'Aumentar X-Burguer' }).click();
  ok(await seen(a.getByText(/X-Burguer: 1 → 2/)), 'quantidade do lanche foi para 2');
  await a.getByText('2x').first().waitFor();
  ok((await total(a))?.includes('51,00'), 'total foi para R$ 51,00');
  ok(await seen(a.getByText(/Troco apagado/)), 'avisa que o troco para R$ 50 deixou de servir');

  // Tela desatualizada: recusa em vez de salvar por cima
  await b.getByRole('button', { name: 'Aumentar X-Burguer' }).click();
  ok(await seen(b.getByText(/Outra pessoa alterou este pedido/)), 'segunda tela desatualizada é recusada');
  await b.getByTestId('item-pedido').filter({ hasText: 'Refrigerante' }).waitFor();
  ok(true, 'a segunda tela se atualiza sozinha e já mostra o refrigerante');
  await b.close();

  // Desconto com motivo
  await openSection(a, 'Desconto, acréscimo e taxa');
  await a.getByLabel('Desconto (R$)').fill('6,00');
  await a.getByLabel('Motivo (fica no histórico)').fill('Cliente fiel');
  await a.getByRole('button', { name: 'Salvar valores' }).click();
  ok(await seen(a.getByText(/desconto R\$\s0,00 → R\$\s6,00/i)), 'desconto aplicado');
  await a.getByText('Desconto', { exact: true }).first().waitFor();
  ok((await total(a))?.includes('45,00'), 'total com desconto R$ 45,00');

  // Pagamento: troco para 50 de novo
  await openSection(a, 'Forma de pagamento');
  await a.getByLabel('Troco para (R$, vazio = sem troco)').fill('50');
  await a.getByRole('button', { name: 'Salvar pagamento' }).click();
  ok(await seen(a.getByText(/Pagamento: Dinheiro, troco para R\$\s50,00/)), 'troco atualizado');
  ok(await seen(a.getByText(/Levar troco de R\$\s5,00/)), 'painel mostra o troco certo (R$ 5,00)');

  const changes = a.getByTestId('alteracoes').locator('li');
  ok(await changes.count() === 4, 'histórico de alterações com 4 linhas');
  ok(await seen(a.getByTestId('alteracoes').getByText('Motivo: Cliente fiel')), 'motivo do desconto no histórico');
  await shot(a, 'historico');

  // O cliente vê o pedido atualizado
  await customer.goto(trackUrl);
  ok(await seen(customer.getByTestId('pedido-alterado')), 'cliente vê o aviso de pedido alterado');
  ok(await seen(customer.getByText('Refrigerante')), 'cliente vê o item novo');
  ok(await seen(customer.getByText(/R\$\s45,00/)), 'cliente vê o total novo');
  await shot(customer, 'cliente');

  // Concluído não edita
  for (const [from, to] of [['novo', 'confirmado'], ['confirmado', 'em_preparo'], ['em_preparo', 'saiu_entrega'], ['saiu_entrega', 'concluido']])
    await platform(tx => tx`UPDATE orders SET status = ${to} WHERE id = ${order.id} AND status = ${from}`);
  await a.reload();
  ok(await a.getByTestId('editar-pedido').count() === 0, 'pedido concluído não mostra edição');
  ok(await seen(a.getByTestId('sem-edicao')), 'e explica por quê');

  const audits = await platform(tx => tx`SELECT metadata FROM audit_logs WHERE tenant_id = ${store.tenant_id} AND action = 'pedido.editado'`);
  ok(audits.length === 4 && !JSON.stringify(audits).includes('Maria'), 'auditoria registrou 4 alterações, sem dados do cliente');
  console.log('editar-pedido: tudo certo');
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
