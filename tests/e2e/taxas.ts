/**
 * Etapa 5 no navegador: a loja conclui pedidos e vê a taxa de cada um no extrato; o superadministrador
 * fecha o mês (sem duplicar ao repetir), estorna a taxa de um pedido, registra o pagamento e vê os
 * alertas de fuga de taxa; a loja vê a fatura paga e o crédito. Sem cobrança real.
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
const shot = async (p: Page, n: string) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/taxas-${String(++step).padStart(2, '0')}-${n}.png`, fullPage: true }); };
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
  await page.waitForURL('**/dashboard?boas-vindas=1');
  await platform(tx => tx`UPDATE users SET email_verified_at = now() WHERE email = ${email}`);
  const [s] = await platform(tx => tx`SELECT id, slug, tenant_id FROM stores WHERE name = ${`Lanchonete ${label} ${run}`}`);
  return { page, store: s as { id: string; slug: string; tenant_id: string }, name: `Lanchonete ${label} ${run}` };
}

/** Cardápio com um combo de R$ 40,00, bairro com entrega de R$ 5,00 e taxa de 5% dos produtos só para esta loja. */
async function seed(s: { id: string; tenant_id: string }) {
  await platform(async tx => {
    const T = s.tenant_id, S = s.id;
    // A loja nasce com o cardápio inicial (X-Burguer, refrigerante, setor Centro); este teste monta o próprio.
    await tx`DELETE FROM products WHERE store_id = ${S}`; await tx`DELETE FROM menu_categories WHERE store_id = ${S}`; await tx`DELETE FROM delivery_areas WHERE store_id = ${S}`;
    await tx`INSERT INTO delivery_areas (tenant_id, store_id, name, fee_cents, min_order_cents, eta_minutes) VALUES (${T}, ${S}, 'Centro', 500, 0, 40)`;
    const [cat] = await tx`INSERT INTO menu_categories (tenant_id, store_id, name, position) VALUES (${T}, ${S}, 'Lanches', 1) RETURNING id`;
    await tx`INSERT INTO products (tenant_id, store_id, category_id, name, price_cents, position) VALUES (${T}, ${S}, ${cat.id}, 'Combo', 4000, 1)`;
    await tx`UPDATE stores SET is_published = true WHERE id = ${S}`;
    const [p] = await tx`INSERT INTO commission_profiles (name, mode, base, rate_bps) VALUES (${`E2E 5% ${run}`}, 'fixo', 'subtotal', 500) RETURNING id`;
    await tx`UPDATE subscriptions SET commission_profile_id = ${p.id}, status = 'ativa' WHERE tenant_id = ${T} AND status <> 'cancelada'`;
  });
}

async function customerOrder(c: Page, slug: string) {
  await c.goto(`${BASE}/loja/${slug}`);
  await c.getByRole('button', { name: /^Combo/ }).click();
  await c.getByRole('dialog').getByRole('button', { name: /^Adicionar/ }).click();
  await c.getByRole('link', { name: /Ver carrinho/ }).click();
  await c.waitForURL('**/finalizar');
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

/** Leva o pedido até concluído pelos botões do painel. */
async function conclude(a: Page, number: number) {
  await a.goto(`${BASE}/dashboard/pedidos`);
  const card = a.getByTestId(`pedido-${number}`);
  for (const [button, next] of [['Confirmar pedido', 'Começar preparo'], ['Começar preparo', 'Saiu para entrega'], ['Saiu para entrega', 'Concluir']] as const) {
    await card.getByRole('button', { name: button }).click();
    await card.getByRole('button', { name: next }).waitFor();
  }
  await card.getByRole('button', { name: 'Concluir' }).click();
  await card.waitFor({ state: 'detached' });
}

await sql`DELETE FROM rate_limits`;
const browser = await chromium.launch();
try {
  const { page: a, store, name } = await ownerWithStore(browser, 'taxas-a');
  await seed(store);
  const c = await (await browser.newContext(phone)).newPage();

  console.log('Pedidos concluídos geram a taxa');
  await customerOrder(c, store.slug);
  await customerOrder(c, store.slug);
  await customerOrder(c, store.slug);
  await conclude(a, 1);
  await conclude(a, 2);
  const fees = await platform(tx => tx`SELECT order_number, base_cents, fee_cents FROM order_platform_fees WHERE store_id = ${store.id} ORDER BY order_number`);
  ok(fees.length === 2 && fees.every(f => f.base_cents === '4000' && f.fee_cents === '200'), 'taxa de 5% de R$ 40,00 = R$ 2,00 em cada pedido concluído');
  await a.goto(`${BASE}/dashboard/cobranca`);
  const extrato = a.getByTestId('extrato');
  ok(await seen(extrato.getByText('#1')) && await seen(extrato.getByText('#2')), 'extrato mostra os dois pedidos');
  ok(await seen(a.getByTestId('resumo-taxas').getByText('R$ 4,00')), 'taxas do mês: R$ 4,00');
  ok(await seen(a.getByText('Mês em andamento')), 'mês em andamento, ainda sem fatura');
  ok(!(await extrato.getByText('#3').count()), 'pedido não concluído não aparece no extrato');
  ok(await a.evaluate(() => document.documentElement.scrollWidth) <= 390, 'tela de cobrança cabe no celular');
  await shot(a, 'extrato-loja');

  // Para fechar a fatura agora, as duas taxas passam para o mês anterior (o fechamento só aceita mês que já terminou).
  await platform(async tx => {
    const rows = await tx`SELECT * FROM order_platform_fees WHERE store_id = ${store.id}`;
    await tx`DELETE FROM order_platform_fees WHERE store_id = ${store.id}`;
    for (const r of rows) {
      await tx`INSERT INTO order_platform_fees (id, tenant_id, store_id, order_id, order_number, month, order_total_cents, base_cents, fee_cents, profile_id, profile_snapshot, exempt_reason, created_at)
        VALUES (${r.id}, ${r.tenant_id}, ${r.store_id}, ${r.order_id}, ${r.order_number}, (date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo') - interval '1 month')::date,
          ${r.order_total_cents}, ${r.base_cents}, ${r.fee_cents}, ${r.profile_id}, ${tx.json(r.profile_snapshot)}, ${r.exempt_reason}, ${r.created_at})`;
    }
  });
  const [{ m: prev }] = await platform(tx => tx`SELECT to_char(date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo') - interval '1 month', 'YYYY-MM-DD') AS m`);
  // Pedido #3 parado há mais de 24 h: alerta de possível fuga de taxa.
  await platform(tx => tx`UPDATE orders SET created_at = now() - interval '25 hours' WHERE store_id = ${store.id} AND number = 3`);

  console.log('Loja comum não entra nas faturas da plataforma');
  const denied = await a.goto(`${BASE}/admin/faturas`);
  ok(denied?.url().endsWith('/dashboard'), 'dono de loja não abre /admin/faturas');

  console.log('Superadministrador fecha o mês');
  const adm = await (await browser.newContext()).newPage();
  const emailAdm = await signup(adm, 'taxas-adm');
  await platform(tx => tx`UPDATE users SET platform_role = 'superadmin' WHERE email = ${emailAdm}`);
  await adm.goto(`${BASE}/admin`);
  await adm.waitForURL('**/admin/mfa');
  const secret = (await adm.locator('code').innerText()).trim();
  await adm.getByLabel('Código de 6 dígitos').fill(totp(secret));
  await adm.getByRole('button', { name: 'Verificar' }).click();
  await adm.waitForURL(`${BASE}/admin`);
  ok(await seen(adm.getByText('Taxas do mês corrente')), 'visão geral do admin mostra as taxas');
  await adm.goto(`${BASE}/admin/faturas`);
  await adm.getByLabel('Mês').selectOption(prev);
  await adm.getByRole('button', { name: 'Fechar mês' }).click();
  ok(await seen(adm.getByText(/fatura\(s\) fechada\(s\)/)), 'mês fechado');
  await adm.getByRole('button', { name: 'Fechar mês' }).click();
  ok(await seen(adm.getByText(/nada novo para fechar/)), 'fechar de novo não duplica');
  const [{ n: invoices }] = await platform(tx => tx`SELECT count(*)::int AS n FROM platform_invoices WHERE tenant_id = ${store.tenant_id}`);
  ok(invoices === 1, 'uma fatura só para a loja');
  const row = adm.getByTestId('faturas').locator('tr', { hasText: name });
  ok(await seen(row.getByText('R$ 4,00').first()) && await seen(row.getByText('A pagar')), 'fatura de R$ 4,00 a pagar');
  ok(await seen(adm.getByTestId('alertas').getByText(name)), 'alerta: pedido aberto há mais de 24 h');
  await shot(adm, 'admin-faturas');

  console.log('Estorno e pagamento');
  await row.getByRole('link').first().click();
  await adm.waitForURL(`**/admin/faturas/${store.tenant_id}?mes=*`);
  const line1 = adm.getByTestId('extrato').locator('tr', { hasText: '#1' });
  await line1.getByText('Estornar taxa').click();
  await line1.getByLabel('Motivo do estorno do pedido #1').fill('pedido de teste');
  await line1.getByRole('button', { name: 'Confirmar estorno' }).click();
  ok(await seen(adm.getByTestId('extrato').getByText('Estornado: R$ 2,00 (pedido de teste)')), 'taxa do pedido #1 estornada');
  ok(await seen(adm.getByText('Crédito pendente: R$ 2,00')), 'crédito de R$ 2,00 para a próxima fatura');
  const inv = adm.getByTestId('faturas').locator('tr').nth(1);
  await inv.getByText('Registrar pagamento').click();
  await inv.getByPlaceholder('Ex.: Pix recebido em 05/01').fill('Pix recebido');
  await inv.getByRole('button', { name: 'Marcar como paga' }).click();
  ok(await seen(adm.getByTestId('faturas').getByText('Paga')), 'pagamento registrado: fatura aparece como paga');
  ok(await seen(adm.getByTestId('faturas').getByText('Pix recebido')), 'observação do pagamento guardada');
  await shot(adm, 'admin-extrato');
  const audit = await platform(tx => tx`SELECT action FROM audit_logs WHERE tenant_id = ${store.tenant_id} AND action LIKE 'fatura.%' ORDER BY id`);
  ok(audit.map(r => r.action).join() === 'fatura.fechada,fatura.estorno,fatura.paga', 'auditoria: fechada, estorno e paga');

  console.log('A loja vê a fatura paga e o crédito');
  await a.goto(`${BASE}/dashboard/cobranca?mes=${prev}`);
  ok(await seen(a.getByTestId('faturas').getByText('Paga')), 'fatura paga no painel da loja');
  ok(await seen(a.getByTestId('extrato').getByText('Estornado: R$ 2,00 (pedido de teste)')), 'estorno aparece no extrato do pedido #1');
  ok(await seen(a.getByTestId('credito').getByText('R$ 2,00')), 'crédito de R$ 2,00 para a próxima fatura');
  await shot(a, 'fatura-loja');

  console.log('Outra loja não vê nada disso');
  const { page: other } = await ownerWithStore(browser, 'taxas-b');
  await other.goto(`${BASE}/dashboard/cobranca?mes=${prev}`);
  ok(await seen(other.getByText('Nenhum pedido concluído neste mês.')) && !(await other.getByTestId('faturas').count()), 'extrato e faturas da outra loja vazios');
  console.log('\nTaxas e faturas: todos os passos passaram.');
} finally {
  await browser.close();
  await sql.end();
}
