/**
 * Conta do cliente no navegador: pedir exige conta com aceite dos termos do cliente (recusado sem o aceite,
 * conferido no servidor), o nome vem preenchido, o pedido fica ligado à conta e aparece em "Minha conta",
 * a loja bloqueia e libera o cliente, termos novos pedem novo aceite, sair e entrar, e excluir a conta.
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
const shot = async (p: Page, n: string) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/conta-cliente-${String(++step).padStart(2, '0')}-${n}.png`, fullPage: true }); };
const seen = (l: ReturnType<Page['getByText']>, timeout = 10000) => l.first().waitFor({ timeout }).then(() => true, () => false);
const phone = { ...devices['iPhone 13'], locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' };

async function signupWithStore(browser: Browser, label: string) {
  const page = await (await browser.newContext(phone)).newPage();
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
  return { page, store: s as { id: string; slug: string; tenant_id: string } };
}

async function seedMenu(s: { id: string; tenant_id: string }) {
  await platform(async tx => {
    const T = s.tenant_id, S = s.id;
    // A loja nasce com o cardápio inicial (X-Burguer, refrigerante, setor Centro); este teste monta o próprio.
    await tx`DELETE FROM products WHERE store_id = ${S}`; await tx`DELETE FROM menu_categories WHERE store_id = ${S}`; await tx`DELETE FROM delivery_areas WHERE store_id = ${S}`;
    await tx`INSERT INTO delivery_areas (tenant_id, store_id, name, fee_cents, min_order_cents, eta_minutes) VALUES (${T}, ${S}, 'Centro', 500, 0, 40)`;
    const [cat] = await tx`INSERT INTO menu_categories (tenant_id, store_id, name, position) VALUES (${T}, ${S}, 'Lanches', 1) RETURNING id`;
    await tx`INSERT INTO products (tenant_id, store_id, category_id, name, price_cents, position) VALUES (${T}, ${S}, ${cat.id}, 'X-Burguer', 2000, 1)`;
    await tx`UPDATE stores SET is_published = true WHERE id = ${S}`;
  });
}

/** Cliente pede 1 X-Burguer para entrega, pagando em dinheiro com troco para 50. Devolve o link de acompanhamento. */

async function addAndOpenCart(c: Page, slug: string) {
  await c.goto(`${BASE}/loja/${slug}`);
  await c.getByRole('button', { name: /^X-Burguer/ }).click();
  await c.getByRole('dialog').getByRole('button', { name: /^Adicionar/ }).click();
  await c.getByRole('link', { name: /Ver carrinho/ }).click();
}

async function fillAndSend(c: Page) {
  const bairro = c.getByLabel('Bairro');
  await bairro.selectOption((await bairro.locator('option', { hasText: 'Centro' }).getAttribute('value'))!);
  await c.getByLabel('Rua').fill('Rua das Flores');
  await c.getByLabel('Número').fill('123');
  await c.getByText('Dinheiro', { exact: true }).click();
  await c.getByRole('button', { name: /^Enviar pedido/ }).click();
}

await sql`DELETE FROM rate_limits`;
const browser = await chromium.launch();
try {
  const { page: a, store } = await signupWithStore(browser, 'conta-cli');
  await seedMenu(store);
  const c = await (await browser.newContext(phone)).newPage();
  const email = `joana-${run}@cliente.test`;

  console.log('Pedir exige conta de cliente');
  await addAndOpenCart(c, store.slug);
  await c.waitForURL('**/conta/entrar**');
  ok(new URL(c.url()).searchParams.get('voltar') === `/loja/${store.slug}/finalizar`, 'sem conta, o finalizar manda entrar e guarda a volta');
  await c.getByRole('link', { name: 'Criar conta', exact: true }).click();
  await c.waitForURL('**/conta/criar**');
  await c.getByLabel('Seu nome').fill('Joana Cliente');
  await c.getByLabel('E-mail').fill(email);
  await c.getByLabel('WhatsApp (com DDD)').fill('(11) 95555-4444');
  await c.getByLabel('Senha', { exact: true }).fill('senha-cliente-123');
  await c.getByLabel('Confirme a senha').fill('senha-cliente-123');
  // Saiu para o WhatsApp e a página recarregou: o que foi digitado continua, menos a senha.
  await c.reload();
  ok(await c.getByLabel('Seu nome').inputValue() === 'Joana Cliente' && await c.getByLabel('E-mail').inputValue() === email, 'cadastro: o que foi digitado continua depois de recarregar');
  ok(await c.getByLabel('Senha', { exact: true }).inputValue() === '', 'cadastro: a senha nunca fica guardada no aparelho');
  ok(!(await c.getByRole('checkbox', { name: /li e aceito os termos de uso do cliente/ }).isChecked()), 'cadastro: o aceite dos termos não é marcado sozinho');
  await c.getByLabel('Senha', { exact: true }).fill('senha-cliente-123');
  await c.getByLabel('Confirme a senha').fill('senha-cliente-123');
  // Burla a trava do navegador: o servidor também recusa sem o aceite.
  await c.locator('input[name="aceite"]').evaluate(e => e.removeAttribute('required'));
  await c.getByRole('button', { name: 'Criar conta e continuar' }).click();
  ok(await seen(c.getByText('marque que tem 18 anos ou mais e aceita os termos do cliente', { exact: false })), 'sem marcar o aceite, a conta não é criada');
  const [{ n: none }] = await platform(tx => tx`SELECT count(*)::int AS n FROM customer_accounts WHERE email = ${email}`);
  ok(none === 0, 'nenhuma conta gravada sem aceite');
  if (await c.getByLabel('Senha', { exact: true }).inputValue() === '') {
    await c.getByLabel('Senha', { exact: true }).fill('senha-cliente-123');
    await c.getByLabel('Confirme a senha').fill('senha-cliente-123');
  }
  await c.getByRole('checkbox', { name: /li e aceito os termos de uso do cliente/ }).check();
  await c.getByRole('button', { name: 'Criar conta e continuar' }).click();
  await c.waitForURL('**/finalizar');
  ok(await c.getByLabel('Seu nome').inputValue() === 'Joana Cliente', 'nome vem preenchido pela conta');
  ok(await seen(c.getByTestId('conta-cliente').getByText(email, { exact: false })), 'finalizar mostra a conta em uso');
  await c.getByLabel('Observações do pedido', { exact: false }).fill('Sem cebola, por favor');
  await c.waitForTimeout(300);
  await c.reload();
  ok(await c.getByLabel('Observações do pedido', { exact: false }).inputValue() === 'Sem cebola, por favor', 'finalizar: a observação digitada continua depois de recarregar');
  await c.getByLabel('Observações do pedido', { exact: false }).fill('');
  const [acc] = await platform(tx => tx`SELECT a.id, a.terms_version, p.context, host(p.ip) AS ip FROM customer_accounts a JOIN customer_term_acceptances p ON p.account_id = a.id WHERE a.email = ${email}`);
  ok(acc && acc.context === 'cadastro' && !!acc.terms_version, 'prova do aceite gravada (versão, contexto e IP)');
  await shot(c, 'finalizar');

  console.log('Pedido ligado à conta e "Minha conta"');
  await fillAndSend(c);
  await c.waitForURL('**/pedido/**?novo=1', { timeout: 20000 });
  const [order] = await platform(tx => tx`SELECT id, customer_account_id FROM orders WHERE store_id = ${store.id}`);
  ok(order.customer_account_id === acc.id, 'pedido gravado com a conta do cliente');
  await c.goto(`${BASE}/conta`);
  ok(await seen(c.getByTestId('dados-cliente').getByText(email, { exact: false })), 'Minha conta mostra os dados');
  ok(await seen(c.getByTestId('pedidos-cliente').getByText(`Lanchonete conta-cli ${run}`)), 'Minha conta lista o pedido com o nome da loja');
  await shot(c, 'minha-conta');

  console.log('Loja bloqueia o cliente');
  await a.goto(`${BASE}/dashboard/pedidos/${order.id}`);
  await a.getByTestId('bloquear-cliente').getByText('Bloquear este cliente…').click();
  await a.getByLabel('Motivo (fica registrado)').fill('Pedido falso, endereço inexistente');
  await a.getByRole('button', { name: 'Bloquear cliente' }).click();
  ok(await seen(a.getByTestId('cliente-bloqueado').getByText('Pedido falso, endereço inexistente', { exact: false })), 'painel mostra o cliente bloqueado com o motivo');
  await addAndOpenCart(c, store.slug);
  await c.waitForURL('**/finalizar');
  await fillAndSend(c);
  ok(await seen(c.getByText('Esta loja não está aceitando pedidos desta conta.', { exact: false })), 'cliente bloqueado não consegue pedir');
  const [{ n: count }] = await platform(tx => tx`SELECT count(*)::int AS n FROM orders WHERE store_id = ${store.id}`);
  ok(count === 1, 'nenhum pedido novo gravado');
  await a.reload();
  await a.getByRole('button', { name: 'Liberar cliente' }).click();
  ok(await seen(a.getByTestId('bloquear-cliente')), 'loja libera o cliente');

  console.log('Termos novos pedem novo aceite');
  await platform(tx => tx`UPDATE customer_accounts SET terms_version = 'antiga' WHERE id = ${acc.id}`);
  await c.goto(`${BASE}/loja/${store.slug}/finalizar`);
  await c.waitForURL('**/conta/aceitar-termos**');
  ok(true, 'com termos desatualizados, o finalizar pede novo aceite');
  await c.getByRole('checkbox', { name: /li e aceito os termos de uso do cliente/ }).check();
  await c.getByRole('button', { name: 'Aceitar e continuar' }).click();
  await c.waitForURL('**/finalizar');
  const ctx = await platform(tx => tx`SELECT context FROM customer_term_acceptances WHERE account_id = ${acc.id} ORDER BY id`);
  ok(ctx.map(r => r.context).join(',') === 'cadastro,novo_aceite', 'novo aceite gravado sem apagar o anterior');

  console.log('Sair, entrar e excluir a conta');
  await c.goto(`${BASE}/conta`);
  await c.getByRole('button', { name: 'Sair desta conta' }).click();
  await c.waitForURL('**/conta/entrar**');
  await c.goto(`${BASE}/conta`);
  await c.waitForURL('**/conta/entrar**');
  ok(true, 'depois de sair, Minha conta pede para entrar');
  await c.getByLabel('E-mail').fill(email);
  await c.getByLabel('Senha').fill('senha-errada-999');
  await c.getByRole('button', { name: 'Entrar' }).click();
  ok(await seen(c.getByText('E-mail ou senha incorretos.')), 'senha errada recusada');
  await c.getByLabel('Senha').fill('senha-cliente-123');
  await c.getByRole('button', { name: 'Entrar' }).click();
  await c.waitForURL(u => u.pathname === '/conta');
  await c.getByTestId('excluir-conta-cliente').getByText('Excluir minha conta').first().click();
  await c.getByLabel('Sua senha').fill('senha-cliente-123');
  await c.getByLabel('Digite EXCLUIR para confirmar').fill('EXCLUIR');
  await c.getByTestId('excluir-conta-cliente').locator('form').getByRole('button', { name: 'Excluir minha conta' }).click();
  await c.waitForURL('**/conta/entrar?conta=excluida');
  ok(await seen(c.getByText('Sua conta foi excluída.')), 'conta excluída');
  const [gone] = await platform(tx => tx`SELECT email, phone, password_hash FROM customer_accounts WHERE id = ${acc.id}`);
  ok(gone.email.endsWith('@contas.invalid') && gone.phone === null && gone.password_hash === null, 'dados pessoais apagados');
  const [{ n: kept }] = await platform(tx => tx`SELECT count(*)::int AS n FROM orders WHERE customer_account_id = ${acc.id}`);
  ok(kept === 1, 'pedido continua com a loja');
  console.log('\nConta do cliente: todos os passos passaram.');
} finally {
  await browser.close();
  await sql.end();
}

function cpfE2e() {
  const b = Array.from({ length: 9 }, () => Math.floor(Math.random() * 10));
  const dv = (n: number[]) => { const r = (n.reduce((s, x, i) => s + x * (n.length + 1 - i), 0) * 10) % 11; return r === 10 ? 0 : r; };
  const d1 = dv(b);
  return [...b, d1, dv([...b, d1])].join('');
}
