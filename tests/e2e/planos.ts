/**
 * Planos no navegador: a página de preços leva ao cadastro com "14 dias grátis"; a conta só nasce com
 * o aceite dos termos; a assinatura mostra o valor e a data da primeira cobrança; o superadministrador
 * fecha o mês (proporcional depois do teste, sem duplicar), registra o pagamento, preenche os dados da
 * empresa e dá cortesia; a loja cancela e não ganha outro teste. Sem cobrança real.
 */
import { chromium, devices, type Page } from 'playwright';
import postgres from 'postgres';
import { totp } from '../../src/server/auth/totp';
import { daysBetween, daysInMonth, proratedCents, monthlyPlan } from '../../src/lib/monthly-pricing';
import { formatCents } from '../../src/lib/money';
import { previousMonth } from '../../src/lib/billing';
import { localDate } from '../../src/lib/hours';

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:3100';
const SHOTS = process.env.E2E_SCREENSHOTS;
const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
const platform = <T,>(fn: (tx: postgres.TransactionSql) => Promise<T>) => sql.begin(async tx => { await tx`SELECT set_config('app.scope', 'platform', true)`; return fn(tx); }) as Promise<T>;
const run = Date.now().toString(36);
function ok(c: unknown, m: string): asserts c { if (!c) throw new Error('FALHOU: ' + m); console.log('  ✓ ' + m); }
let step = 0;
const shot = async (p: Page, n: string) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/planos-${String(++step).padStart(2, '0')}-${n}.png`, fullPage: true }); };
const seen = (l: ReturnType<Page['getByText']>, timeout = 10000) => l.filter({ visible: true }).first().waitFor({ timeout }).then(() => true, () => false);
const phone = { ...devices['iPhone 13'], locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' };
const TZ = 'America/Sao_Paulo';

async function fillSignup(page: Page, label: string) {
  await page.getByLabel('Nome completo').fill(`Pessoa ${label}`);
  await page.getByLabel('E-mail').fill(`${label}-${run}@exemplo.test`);
  await page.getByLabel('Telefone').fill('(11) 98888-7777');
  await page.getByLabel('WhatsApp').fill('11988887777');
  await page.getByLabel('Senha', { exact: true }).fill('senha-forte-123');
  await page.getByLabel('Confirme a senha').fill('senha-forte-123');
  return `${label}-${run}@exemplo.test`;
}

const browser = await chromium.launch();
try {
  console.log('Preços: só os planos e "14 dias grátis", sem taxa por pedido');
  const page = await (await browser.newContext(phone)).newPage();
  await page.goto(`${BASE}/precos`);
  const plans = page.getByTestId('planos');
  ok(await seen(plans.getByText('R$ 79,99')) && await seen(plans.getByText('R$ 149,99')) && await seen(plans.getByText('R$ 229,99')), 'três planos com os preços aprovados');
  ok(!(await page.getByText(/5%|percentual/).count()), 'nenhuma menção a taxa percentual');
  await shot(page, 'precos');
  await plans.getByRole('listitem').filter({ hasText: 'de 151 a 350' }).getByRole('link', { name: '14 dias grátis' }).click();
  await page.waitForURL('**/cadastro?plano=profissional');
  ok(await seen(page.getByText('14 dias grátis · plano Pro')), 'cadastro lembra o plano escolhido');

  console.log('Conta só nasce com o aceite dos termos');
  const email = await fillSignup(page, 'planos');
  ok(await seen(page.getByText(/Tenho 18 anos ou mais, li e aceito/)), 'caixa de aceite com declaração de idade');
  await page.getByRole('button', { name: 'Criar conta' }).click();
  ok(await seen(page.getByText('É preciso aceitar os termos de uso e a política de privacidade.')), 'sem marcar a caixa, o servidor recusa');
  ok(page.url().includes('/cadastro'), 'sem marcar a caixa, a conta não é criada');
  ok(!(await platform(tx => tx`SELECT 1 FROM users WHERE email = ${email}`)).length, 'nenhum usuário gravado sem aceite');
  await fillSignup(page, 'planos');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await page.waitForURL('**/onboarding**');
  const [proof] = await platform(tx => tx`SELECT t.version, t.context, t.ip IS NOT NULL AS has_ip, t.user_agent IS NOT NULL AS has_ua
    FROM term_acceptances t JOIN users u ON u.id = t.user_id WHERE u.email = ${email}`);
  ok(proof?.context === 'cadastro' && proof.has_ua, 'aceite gravado com versão, data e navegador');

  console.log('Cadastro da loja e assinatura');
  const name = `Lanchonete Planos ${run}`;
  await page.getByLabel('Nome fantasia').fill(name);
  await page.getByText('Endereço disponível.').waitFor();
  await page.getByLabel('Segmento').selectOption('Lanchonete');
  await page.getByLabel('WhatsApp de atendimento').fill('11977776666');
  await page.getByRole('button', { name: 'Criar estabelecimento' }).click();
  await page.waitForURL('**/assinar?plano=profissional');
  const resumo = page.getByTestId('resumo-assinatura');
  ok(await seen(resumo.getByText('Hoje você paga R$ 0,00')) && await seen(resumo.getByText('R$ 149,99')), 'resumo mostra R$ 0,00 hoje e o valor do plano');
  await shot(page, 'assinar');
  ok((await page.goto(`${BASE}/dashboard`))?.url().includes('/assinar'), 'sem assinar, o painel manda para a assinatura');
  await page.locator('label', { hasText: 'de 151 a 350' }).click();
  ok(await seen(resumo.getByText('R$ 149,99')), 'escolher o plano Pro na tela de assinatura');
  await page.getByLabel('CPF ou CNPJ').fill('111.111.111-11');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Começar 14 dias grátis' }).click();
  ok(await seen(page.getByText(/CPF ou CNPJ inválido/)), 'documento inválido é recusado');
  const doc = cpfE2e();
  await page.getByLabel('CPF ou CNPJ').fill(doc);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Começar 14 dias grátis' }).click();
  await page.waitForURL('**/dashboard?boas-vindas=1');
  ok(await seen(page.getByText(/teste grátis: faltam 14 dia/)), 'painel mostra o teste grátis');
  const [chosen] = await platform(tx => tx`SELECT s.plan_code FROM subscriptions s JOIN tenants t ON t.id = s.tenant_id WHERE t.name = ${name}`);
  ok(chosen?.plan_code === 'profissional', 'depois de corrigir o CPF, a assinatura fica no plano escolhido (Pro)');
  await page.goto(`${BASE}/dashboard/cobranca`);
  ok(await seen(page.getByTestId('meu-plano').getByText(/Pro/)) && await seen(page.getByTestId('dias-teste')), 'Plano e cobrança mostra o plano e os dias de teste');
  await shot(page, 'cobranca-teste');
  const [store] = await platform(tx => tx`SELECT id, tenant_id FROM stores WHERE name = ${name}`);

  console.log('Mesmo CPF em outra loja não ganha outro teste');
  const other = await (await browser.newContext(phone)).newPage();
  await other.goto(`${BASE}/cadastro`);
  await fillSignup(other, 'planos-outra');
  await other.getByRole('checkbox').check();
  await other.getByRole('button', { name: 'Criar conta' }).click();
  await other.waitForURL('**/onboarding**');
  await other.getByLabel('Nome fantasia').fill(`Outra Planos ${run}`);
  await other.getByText('Endereço disponível.').waitFor();
  await other.getByLabel('Segmento').selectOption('Lanchonete');
  await other.getByLabel('WhatsApp de atendimento').fill('11977776666');
  await other.getByRole('button', { name: 'Criar estabelecimento' }).click();
  await other.waitForURL('**/assinar**');
  await other.getByLabel('CPF ou CNPJ').fill(doc);
  await other.getByRole('checkbox').check();
  await other.getByRole('button', { name: 'Começar 14 dias grátis' }).click();
  ok(await seen(other.getByText(/já usou os 14 dias grátis/)), 'segundo teste com o mesmo CPF é recusado');

  console.log('Loja comum não entra nas mensalidades da plataforma');
  const denied = await page.goto(`${BASE}/admin/faturas`);
  ok(denied?.url().endsWith('/dashboard'), 'dono de loja não abre /admin/faturas');

  console.log('Superadministrador: dados da empresa, fechamento do mês, pagamento e cortesia');
  const adm = await (await browser.newContext()).newPage();
  await adm.goto(`${BASE}/cadastro`);
  const emailAdm = await fillSignup(adm, 'planos-adm');
  await adm.getByRole('checkbox').check();
  await adm.getByRole('button', { name: 'Criar conta' }).click();
  await adm.waitForURL('**/onboarding**');
  await platform(tx => tx`UPDATE users SET platform_role = 'superadmin' WHERE email = ${emailAdm}`);
  await adm.goto(`${BASE}/admin`);
  await adm.waitForURL('**/admin/mfa');
  const secret = (await adm.locator('code').innerText()).trim();
  await adm.getByLabel('Código de 6 dígitos').fill(totp(secret));
  await adm.getByRole('button', { name: 'Verificar' }).click();
  await adm.waitForURL(`${BASE}/admin`);

  await adm.goto(`${BASE}/admin/configuracoes`);
  const empresa = adm.getByTestId('form-empresa');
  await empresa.getByLabel('Razão social').fill(`Empresa Teste ${run} Ltda`);
  await empresa.getByLabel(/CNPJ/).fill('11.222.333/0001-81');
  await empresa.getByLabel('Endereço da sede').fill('Rua das Flores, 100, Centro, São Paulo/SP');
  await empresa.getByLabel(/Cidade do foro/).fill('São Paulo/SP');
  await empresa.getByRole('button', { name: 'Salvar dados da empresa' }).click();
  ok(await seen(adm.getByText('Dados da empresa salvos.')), 'dados da empresa salvos');
  await adm.goto(`${BASE}/termos`);
  ok(await seen(adm.getByText(`Empresa Teste ${run} Ltda`)) && await seen(adm.getByText(/11\.222\.333\/0001-81/)), 'termos mostram razão social e CNPJ');
  ok(await seen(adm.getByText(/comarca de São Paulo\/SP/)), 'foro da sede nos termos');
  ok(await seen(adm.getByRole('heading', { name: /Falhas e vulnerabilidades/ })), 'termos têm a cláusula de falhas');
  await adm.goto(`${BASE}/privacidade`);
  ok(await seen(adm.getByRole('heading', { name: /Seus direitos/ })) && await seen(adm.getByRole('heading', { name: /incidente de segurança/ })), 'política de privacidade completa');

  // A loja assinou no mês passado (dia 2, meio-dia): o teste acabou no dia 16 e a cobrança é proporcional dali até o fim do mês.
  const prev = previousMonth(new Date());
  const subscribedAt = new Date(`${prev.slice(0, 8)}02T15:00:00Z`);
  const trialEndsAt = new Date(subscribedAt.getTime() + 14 * 86_400_000);
  await platform(tx => tx`UPDATE subscriptions SET subscribed_at = ${subscribedAt}, trial_ends_at = ${trialEndsAt}
    WHERE tenant_id = ${store.tenant_id} AND status <> 'cancelada'`);
  const [py, pm] = prev.split('-').map(Number);
  const nextMonth = pm === 12 ? `${py + 1}-01-01` : `${py}-${String(pm + 1).padStart(2, '0')}-01`;
  const days = daysBetween(localDate(trialEndsAt, TZ), nextMonth);
  const expected = proratedCents(monthlyPlan('essencial')!.cents, days, daysInMonth(prev));

  await adm.goto(`${BASE}/admin/faturas`);
  await adm.getByLabel('Mês').selectOption(prev);
  await adm.getByRole('button', { name: 'Fechar mês' }).click();
  ok(await seen(adm.getByText(/fatura\(s\) fechada\(s\)|já estava/)), 'mês fechado');
  await adm.getByRole('button', { name: 'Fechar mês' }).click();
  ok(await seen(adm.getByText(/nada novo para fechar/)), 'fechar de novo não duplica');
  const inv = await platform(tx => tx`SELECT plan_code, billable_days, total_cents, status FROM platform_invoices WHERE tenant_id = ${store.tenant_id}`);
  ok(inv.length === 1, 'uma fatura só para a loja');
  ok(inv[0].plan_code === 'essencial' && inv[0].billable_days === days && Number(inv[0].total_cents) === expected,
    `fatura proporcional: ${days} dias de Essencial = ${formatCents(expected)}`);
  const row = adm.getByTestId('faturas').locator('tr', { hasText: name });
  ok(await seen(row.getByText(formatCents(expected)).first()) && await seen(row.getByText('A pagar')), 'fatura a pagar na lista');
  await shot(adm, 'admin-mensalidades');
  await row.getByText('Registrar pagamento').click();
  await row.getByPlaceholder(/Pix recebido/).fill('Pix recebido no teste');
  await row.getByRole('button', { name: 'Marcar como paga' }).click();
  ok(await row.waitFor({ state: 'detached', timeout: 10000 }).then(() => true, () => false), 'fatura paga sai da lista de abertas');
  await adm.goto(`${BASE}/admin/faturas?ver=pagas`);
  ok(await seen(adm.getByTestId('faturas').locator('tr', { hasText: name }).getByText('Paga', { exact: true })), 'fatura aparece em "Pagas"');
  const [paid] = await platform(tx => tx`SELECT status, payment_note FROM platform_invoices WHERE tenant_id = ${store.tenant_id}`);
  ok(paid.status === 'paga' && paid.payment_note === 'Pix recebido no teste', 'pagamento gravado com a observação');

  await page.goto(`${BASE}/dashboard/cobranca`);
  ok(await seen(page.getByTestId('faturas').getByText('Paga')), 'a loja vê a fatura paga');

  await adm.goto(`${BASE}/admin/estabelecimentos/${store.tenant_id}`);
  ok(await seen(adm.getByTestId('aceite-termos').getByText(/Aceitou os termos \(versão/)), 'ficha da loja mostra a prova do aceite');

  console.log('Cancelar: sem fidelidade, e assinar de novo não dá outro teste');
  await page.goto(`${BASE}/dashboard/cobranca`);
  const cancel = page.getByTestId('cancelar-assinatura');
  await cancel.locator('summary').click();
  await cancel.getByLabel(/Digite CANCELAR/).fill('CANCELAR');
  await cancel.getByRole('button', { name: 'Cancelar assinatura' }).click();
  await page.waitForURL('**/assinar**');
  ok(await seen(page.getByRole('button', { name: 'Assinar', exact: true })) && !(await page.getByRole('button', { name: /dias grátis/ }).count()), 'depois de cancelar, assina sem novo teste grátis');
  const [pub] = await platform(tx => tx`SELECT is_published FROM stores WHERE id = ${store.id}`);
  ok(pub.is_published === false, 'cardápio sai do ar ao cancelar');

  await adm.goto(`${BASE}/admin/estabelecimentos/${store.tenant_id}`);
  await adm.getByTestId('ficha-plano').getByRole('button', { name: 'Dar cortesia (isento)' }).click();
  ok(await seen(adm.getByTestId('ficha-plano').getByText(/Cortesia/)), 'superadmin dá cortesia');
  const dash = await page.goto(`${BASE}/dashboard`);
  ok(dash?.url().endsWith('/dashboard') ?? false, 'loja em cortesia usa o painel sem assinar');
  ok(await seen(page.getByText('Seu estabelecimento está isento (cortesia).')), 'painel mostra a cortesia');
  console.log('OK');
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
