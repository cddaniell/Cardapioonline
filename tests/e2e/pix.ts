/**
 * Etapa 6 no navegador: a loja conecta a conta Asaas, o cliente paga com Pix pelo celular (QR code e
 * copia e cola), o pedido só aparece no painel depois do pagamento (aviso do Asaas ou "Já paguei"),
 * a comanda mostra "PAGO", e o cancelamento devolve o Pix. O Asaas aqui é um servidor falso local:
 * o sistema precisa estar rodando com ASAAS_BASE_URL=http://127.0.0.1:3199/v3 e ASAAS_PLATFORM_WALLET_ID.
 */
import { chromium, devices, type Browser, type Page } from 'playwright';
import postgres from 'postgres';
import { FakeAsaas } from '../support/fake-asaas';

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:3100';
const SHOTS = process.env.E2E_SCREENSHOTS;
const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
const platform = <T,>(fn: (tx: postgres.TransactionSql) => Promise<T>) => sql.begin(async tx => { await tx`SELECT set_config('app.scope', 'platform', true)`; return fn(tx); }) as Promise<T>;
const run = Date.now().toString(36);
function ok(c: unknown, m: string): asserts c { if (!c) throw new Error('FALHOU: ' + m); console.log('  ✓ ' + m); }
let step = 0;
const shot = async (p: Page, n: string) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/pix-${String(++step).padStart(2, '0')}-${n}.png`, fullPage: true }); };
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

async function pixOrder(c: Page, slug: string) {
  await c.goto(`${BASE}/loja/${slug}`);
  await c.getByRole('button', { name: /^Combo/ }).click();
  await c.getByRole('dialog').getByRole('button', { name: /^Adicionar/ }).click();
  await c.getByRole('link', { name: /Ver carrinho/ }).click();
  await entrarParaPedir(c);
  await c.getByLabel('Seu nome').fill('Maria Cliente');
  await c.getByLabel('Seu WhatsApp (com DDD)').fill('(11) 98888-7777');
  await c.getByText('Retirar na loja', { exact: false }).click();
  await c.getByTestId('pix-agora').check();
  return c;
}

const lastOrder = async (storeId: string) => (await platform(tx => tx`
  SELECT o.id, o.number, o.status, p.external_id, p.status AS pix FROM orders o JOIN order_payments p ON p.order_id = o.id
  WHERE o.store_id = ${storeId} ORDER BY o.created_at DESC LIMIT 1`))[0];

await sql`DELETE FROM rate_limits`;
const fake = await new FakeAsaas().start(Number(process.env.E2E_ASAAS_PORT ?? 3199));
const browser = await chromium.launch();
try {
  const { page: a, store } = await ownerWithStore(browser, 'pix');
  await seed(store);

  console.log('Loja conecta a conta Asaas');
  await a.goto(`${BASE}/dashboard/pagamentos`);
  ok(await a.locator('a[href="/dashboard/pagamentos"]').count() > 0, 'menu tem "Pix online"');
  ok(await seen(a.getByTestId('pix-online')), 'Pix online disponível (a plataforma ligou)');
  const key = `$aact_loja_e2e_${run}_0123456789`;
  fake.addAccount(key);
  await a.getByLabel('Chave de API do Asaas').fill('chave-errada-que-o-asaas-recusa-123');
  await a.getByLabel(/E-mail para o Asaas/).fill(`pix-${run}@exemplo.test`);
  await a.getByRole('button', { name: 'Conectar conta Asaas' }).click();
  ok(await seen(a.getByText(/O Asaas recusou a chave/)), 'chave inválida é recusada pelo Asaas');
  ok(await a.getByLabel(/E-mail para o Asaas/).inputValue() === `pix-${run}@exemplo.test`, 'e-mail continua preenchido depois do erro');
  ok(await a.getByLabel('Chave de API do Asaas').inputValue() === '', 'a chave recusada não volta para a tela');
  await a.getByLabel('Chave de API do Asaas').fill(key);
  await a.getByRole('button', { name: 'Conectar conta Asaas' }).click();
  ok(await seen(a.getByText(/^Conectada em/)), 'conta conectada');
  ok(await seen(a.getByTestId('pix-online').getByText('Ligado', { exact: true })), 'Pix online ligado');
  ok(fake.webhooks.length === 1 && fake.webhooks[0].url.startsWith(`${BASE}/api/pagamentos/asaas/`), 'aviso de pagamento cadastrado no Asaas da loja');
  const [acc] = await platform(tx => tx`SELECT api_key_enc FROM store_payment_accounts WHERE store_id = ${store.id}`);
  ok(acc && !String(acc.api_key_enc).includes(key), 'chave guardada criptografada');
  ok(!(await a.content()).includes(key), 'a chave não volta para a tela');
  await shot(a, 'conta-conectada');

  console.log('Cliente paga com Pix (aviso do Asaas)');
  const c = await (await browser.newContext(phone)).newPage();
  await pixOrder(c, store.slug);
  await c.getByLabel('CPF de quem vai pagar').fill('111.111.111-11');
  await shot(c, 'checkout-pix');
  await c.getByRole('button', { name: /^Pagar com Pix/ }).click();
  ok(await seen(c.getByText('Informe um CPF válido', { exact: false })), 'CPF inválido é recusado');
  await c.getByLabel('CPF de quem vai pagar').fill('529.982.247-25');
  await c.getByRole('button', { name: /^Pagar com Pix/ }).click();
  await c.waitForURL('**/pedido/**', { timeout: 20000 });
  const box = c.getByTestId('pix-pagar');
  ok(await seen(box.getByRole('heading', { name: /Pague R\$\s40,00 com Pix/ })), 'página mostra o valor do Pix');
  ok(await seen(box.getByRole('img', { name: 'QR code do Pix' })) && await seen(box.getByTestId('pix-copia-cola')), 'QR code e copia e cola');
  ok(await seen(box.getByRole('button', { name: 'Copiar código Pix' })) && await seen(box.getByTestId('pix-prazo')), 'botão copiar e prazo');
  await shot(c, 'pagar-pix');
  const o1 = await lastOrder(store.id);
  ok(o1.status === 'aguardando_pagamento' && o1.pix === 'pendente', 'pedido aguardando pagamento');
  const pay1 = fake.payments.get(o1.external_id)!;
  ok((pay1.split ?? []).length === 0 && fake.customers.at(-1)?.cpfCnpj === '52998224725', 'cobrança sem divisão (valor inteiro para a loja) e CPF só no Asaas');
  const [{ cpf }] = await platform(tx => tx`SELECT count(*)::int AS cpf FROM orders WHERE id = ${o1.id} AND row_to_json(orders)::text LIKE '%52998224725%'`);
  ok(cpf === 0, 'CPF não fica gravado no pedido');

  const firstPoll = a.waitForResponse(r => r.url().includes('/pedidos/pulso'));
  await a.goto(`${BASE}/dashboard/pedidos`);
  await firstPoll;
  ok(!(await seen(a.getByTestId(`pedido-${o1.number}`), 3000)), 'painel não mostra o pedido antes de pagar');

  fake.pay(o1.external_id);
  const hook = fake.webhooks[0];
  const forged = await fetch(hook.url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'asaas-access-token': 'token-falso' }, body: JSON.stringify({ id: `evt_x_${run}`, event: 'PAYMENT_RECEIVED', payment: { id: o1.external_id } }) });
  ok(forged.status === 401, 'aviso com token falso é recusado');
  const res = await fetch(hook.url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'asaas-access-token': hook.authToken }, body: JSON.stringify({ id: `evt_1_${run}`, event: 'PAYMENT_RECEIVED', payment: { id: o1.external_id } }) });
  ok(res.status === 200, 'aviso do Asaas aceito');
  ok(await seen(c.getByRole('heading', { name: /Pix pago!/ }), 15000), 'cliente vê "Pix pago!" sozinho');
  await shot(c, 'pix-pago');

  ok(await seen(a.getByText(`Pedido novo! #${o1.number}`), 20000), 'alarme de pedido novo toca no painel aberto depois do pagamento');
  const card = a.getByTestId(`pedido-${o1.number}`);
  ok(await seen(card, 15000) && await seen(card.getByText('Pix pago')), 'pedido aparece no painel como "Pix pago"');
  await shot(a, 'painel-pix-pago');
  await card.getByRole('link').first().click();
  ok(await seen(a.getByTestId('pix-status').getByText('Pix pago')), 'detalhe mostra "Pix pago"');
  const printUrl = await a.getByRole('link', { name: /Imprimir/ }).first().getAttribute('href');
  const pr = await (await browser.newContext()).newPage();
  await pr.addInitScript(() => { window.print = () => {}; });
  await pr.context().addCookies(await a.context().cookies());
  await pr.goto(`${BASE}${printUrl}`);
  ok(await seen(pr.getByText('PAGO pelo Pix – não cobrar')), 'comanda avisa para não cobrar');
  await pr.close();

  console.log('Cancelar pedido pago devolve o Pix');
  await a.getByText('Cancelar pedido…').click();
  await a.getByLabel(/Motivo do cancelamento/).fill('Acabou o ingrediente');
  await a.getByRole('button', { name: 'Confirmar cancelamento' }).click();
  ok(await seen(a.getByTestId('status-pedido').getByText('Cancelado')), 'pedido cancelado');
  ok(await seen(a.getByTestId('pix-status').getByText('Pix devolvido')), 'detalhe mostra "Pix devolvido"');
  ok(fake.payments.get(o1.external_id)!.status === 'REFUNDED', 'devolução pedida no Asaas');
  await shot(a, 'pix-devolvido');
  const [fee] = await platform(tx => tx`SELECT count(*)::int AS n FROM order_platform_fees WHERE order_id = ${o1.id}`);
  ok(fee.n === 0, 'pedido cancelado não gera taxa');

  console.log('Cliente toca em "Já paguei"');
  const c2 = await (await browser.newContext(phone)).newPage();
  await pixOrder(c2, store.slug);
  await c2.getByLabel('CPF de quem vai pagar').fill('52998224725');
  await c2.getByRole('button', { name: /^Pagar com Pix/ }).click();
  await c2.waitForURL('**/pedido/**', { timeout: 20000 });
  await c2.getByRole('button', { name: 'Já paguei' }).click();
  ok(await seen(c2.getByText('Ainda não chegou', { exact: false })), '"Já paguei" sem pagamento avisa que ainda não chegou');
  const o2 = await lastOrder(store.id);
  fake.pay(o2.external_id);
  await c2.getByRole('button', { name: 'Já paguei' }).click();
  ok(await seen(c2.getByRole('heading', { name: /Pix pago!/ }), 15000), '"Já paguei" confere no Asaas e confirma');
  ok((await lastOrder(store.id)).status === 'novo', 'pedido entrou na fila da loja');

  console.log('Desligar o Pix online');
  await a.goto(`${BASE}/dashboard/pagamentos`);
  await a.getByRole('button', { name: 'Desligar Pix online' }).click();
  ok(await seen(a.getByText('Pix online desligado.', { exact: false })), 'Pix online desligado');
  await c2.goto(`${BASE}/loja/${store.slug}`);
  await c2.getByRole('button', { name: /^Combo/ }).click();
  await c2.getByRole('dialog').getByRole('button', { name: /^Adicionar/ }).click();
  await c2.getByRole('link', { name: /Ver carrinho/ }).click();
  await entrarParaPedir(c2);
  ok(!(await seen(c2.getByTestId('pix-agora'), 2000)), 'opção some do cardápio quando a loja desliga');
  console.log('\nPix online: todos os passos passaram.');
} finally {
  await browser.close();
  await fake.stop();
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
