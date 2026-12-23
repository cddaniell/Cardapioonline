/** Cupom de desconto operado pelo estabelecimento e resgatado no checkout móvel. */
import assert from 'node:assert/strict';
import { chromium, devices } from 'playwright';
import postgres from 'postgres';

const base = process.env.E2E_BASE_URL ?? 'http://localhost:3100';
const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
const browser = await chromium.launch();

try {
  await sql`DELETE FROM rate_limits`;
  const admin = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const label = 'Cupom E2E ' + Date.now().toString(36);
  await admin.goto(base + '/cadastro');
  await admin.getByLabel('Nome completo').fill('Pessoa Cupom');
  await admin.getByLabel('E-mail').fill(label.toLowerCase().replaceAll(' ', '-') + '@exemplo.test');
  await admin.getByLabel('Telefone').fill('(11) 98888-7777');
  await admin.getByLabel('WhatsApp', { exact: true }).fill('11988887777');
  await admin.getByLabel('Senha', { exact: true }).fill('senha-forte-do-teste-123');
  await admin.getByLabel('Confirme a senha').fill('senha-forte-do-teste-123');
  await admin.getByRole('checkbox').check();
  await admin.getByRole('button', { name: 'Criar conta' }).click();
  await admin.waitForURL('**/onboarding**');
  await admin.getByLabel('Nome fantasia').fill(label);
  await admin.getByText('Endereço disponível.').waitFor();
  await admin.getByLabel('Segmento').selectOption('Lanchonete');
  await admin.getByLabel('WhatsApp de atendimento').fill('11977776666');
  await admin.getByRole('button', { name: 'Criar estabelecimento' }).click();
  // etapa 3: escolher o plano e começar os 14 dias grátis
  await admin.waitForURL('**/assinar**');
  await admin.getByLabel('CPF ou CNPJ').fill(cpfE2e());
  await admin.getByRole('checkbox').check();
  await admin.getByRole('button', { name: 'Começar 14 dias grátis' }).click();
  await admin.waitForURL('**/dashboard?boas-vindas=1');

  const [store] = await sql.begin(async tx => {
    await tx`SELECT set_config('app.scope', 'platform', true)`;
    return tx`UPDATE stores SET is_published = true, accepts_pickup = true WHERE name = ${label} RETURNING id, slug`;
  });
  assert.ok(store);

  await admin.goto(base + '/dashboard/marketing/cupons');
  await admin.getByLabel('Código', { exact: true }).fill('BEMVINDO');
  await admin.getByLabel('Desconto em reais').fill('5,00');
  await admin.getByLabel('Valor mínimo em produtos').fill('15,00');
  await admin.getByLabel('Limite total de pedidos').fill('1');
  await admin.getByRole('button', { name: 'Criar cupom' }).click();
  await admin.getByText('Cupom criado.').waitFor();

  const customer = await browser.newPage({ ...devices['iPhone 13'] });
  await customer.goto(base + '/loja/' + store.slug);
  await customer.getByRole('button', { name: /^X-Burguer/ }).click();
  await customer.getByRole('dialog').getByRole('button', { name: /^Adicionar/ }).click();
  await customer.getByRole('link', { name: /Ver carrinho/ }).click();
  await customer.waitForURL('**/finalizar');
  await customer.getByRole('radio', { name: /Retirar na loja/ }).check();
  await customer.getByLabel('Seu nome').fill('Cliente Cupons');
  await customer.getByLabel('Seu WhatsApp (com DDD)', { exact: true }).fill('11999999999');
  await customer.getByLabel('Cupom de desconto').fill('bemvindo');
  await customer.getByRole('button', { name: 'Aplicar cupom' }).click();
  await customer.getByText('Cupom aplicado.').waitFor();
  assert.match(await customer.getByTestId('total').textContent() ?? '', /20,00/);
  await customer.getByRole('button', { name: /Enviar pedido/ }).click();
  await customer.waitForURL('**/pedido/**');
  await customer.getByRole('heading', { name: 'Pedido #1 recebido!' }).waitFor();
  const [order] = await sql.begin(async tx => {
    await tx`SELECT set_config('app.scope', 'platform', true)`;
    return tx`SELECT discount_cents, total_cents FROM orders WHERE store_id = ${store.id}`;
  });
  assert.deepEqual({ ...order }, { discount_cents: 500, total_cents: 2000 });
  console.log('Cupons: criação, validação, compra móvel e total persistido passaram.');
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
