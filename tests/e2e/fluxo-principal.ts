/**
 * Teste ponta a ponta no navegador (Playwright) contra o app rodando em E2E_BASE_URL.
 * Cobre: cadastro, onboarding, publicação (exige e-mail confirmado), cardápio público,
 * isolamento entre duas lojas, MFA do superadministrador e suspensão.
 * Lê os links de e-mail do log do servidor (MAIL_DRIVER=console) em E2E_SERVER_LOG.
 */
import { readFileSync } from 'node:fs';
import { chromium, type Locator, type Page } from 'playwright';
import postgres from 'postgres';
import { totp } from '../../src/server/auth/totp';

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:3100';
const LOG = process.env.E2E_SERVER_LOG!;
const SHOTS = process.env.E2E_SCREENSHOTS;
const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
const run = Date.now().toString(36);
let step = 0;
/** Consulta de verificação em escopo de plataforma (o RLS esconde tudo sem escopo). */
const platform = <T,>(fn: (tx: postgres.TransactionSql) => Promise<T>) => sql.begin(async tx => { await tx`SELECT set_config('app.scope', 'platform', true)`; return fn(tx); }) as Promise<T>;

function assert(cond: unknown, msg: string): asserts cond { if (!cond) throw new Error('FALHOU: ' + msg); console.log('  ✓ ' + msg); }
const visible = (l: Locator) => l.first().waitFor({ timeout: 8000 }).then(() => true, () => false);
async function shot(page: Page, name: string) { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${String(++step).padStart(2, '0')}-${name}.png`, fullPage: true }); }
function lastLink(kind: string, email: string): string {
  const log = readFileSync(LOG, 'utf8');
  const blocks = log.split('[mailer]').filter(b => b.includes(`para=${email}`));
  const m = blocks.at(-1)?.match(new RegExp(`(https?://\\S+/${kind}/[\\w-]+)`));
  if (!m) throw new Error(`link ${kind} não encontrado para ${email}`);
  return m[1].replace(/^https?:\/\/[^/]+/, BASE);
}

async function signup(page: Page, label: string) {
  const email = `${label}-${run}@exemplo.test`;
  await page.goto(`${BASE}/cadastro`);
  await page.getByLabel('Nome completo').fill(`Pessoa ${label}`);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Telefone').fill('(11) 98888-7777');
  await page.getByLabel('WhatsApp').fill('11988887777');
  await page.getByLabel('Senha', { exact: true }).fill('senha-forte-123');
  await page.getByLabel('Confirme a senha').fill('senha-forte-123');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await page.waitForURL('**/onboarding');
  return email;
}

async function createStore(page: Page, name: string) {
  await page.getByLabel('Nome fantasia').fill(name);
  await page.getByText('Endereço disponível.').waitFor();
  await page.getByLabel('Segmento').selectOption('Lanchonete');
  await page.getByLabel('WhatsApp de atendimento').fill('11977776666');
  await shot(page, 'onboarding');
  await page.getByRole('button', { name: 'Criar estabelecimento' }).click();
  await page.waitForURL('**/dashboard?boas-vindas=1');
  return (await page.locator('p.font-mono').first().innerText()).split('/loja/')[1];
}

// Execuções seguidas vêm do mesmo IP: zera os contadores de tentativa antes do teste (banco de teste/dev).
await sql`DELETE FROM rate_limits`;
const browser = await chromium.launch();
try {
  console.log('Landing e planos');
  const anon = await browser.newPage();
  await anon.goto(BASE);
  assert(await visible(anon.getByRole('heading', { level: 1 })), 'landing carrega');
  const landing = await anon.locator('main').innerText();
  assert(!/mensalidade|taxa|planos?\b|R\$ 0\b|79,99|149,99|349,99/i.test(landing), 'página inicial não mostra planos, mensalidade nem taxa');
  await shot(anon, 'landing');
  // Marca NextMenu: título, logo, favicon, ícone do iPhone, manifesto e nenhum nome antigo.
  assert((await anon.title()).startsWith('NextMenu'), 'título com a marca NextMenu');
  assert(await visible(anon.getByTestId('logo-plataforma').first()), 'logo NextMenu no topo');
  assert(await anon.locator('link[rel="apple-touch-icon"][href*="/brand/apple-touch-icon.png"]').count() === 1, 'ícone do iPhone');
  assert(await anon.locator('link[rel="icon"][href*="/brand/favicon"]').count() >= 1, 'favicon da marca');
  assert(!/Card[aá]pio Online/i.test(await anon.locator('body').innerText()), 'sem o nome antigo na página inicial');
  for (const f of ['/brand/nextmenu-logo.svg', '/brand/nextmenu-symbol.svg', '/icons/icon-512.png', '/icons/maskable-512.png', '/brand/nextmenu-compartilhar.jpg']) {
    assert((await anon.request.get(BASE + f)).ok(), `arquivo da marca ${f}`);
  }
  const manifest = await (await anon.request.get(`${BASE}/painel.webmanifest`)).json();
  assert(manifest.name.startsWith('NextMenu') && manifest.theme_color === '#101010' && manifest.icons.some((i: { purpose: string }) => i.purpose === 'maskable'), 'manifesto do app NextMenu');
  await anon.goto(`${BASE}/precos`);
  assert(await visible(anon.getByText(/5% dos produtos/)), 'taxa padrão vem do banco (página Preços)');

  console.log('Lanchonete A: cadastro, loja e publicação');
  const ctxA = await browser.newContext();
  const a = await ctxA.newPage();
  const emailA = await signup(a, 'loja-a');
  const slugA = await createStore(a, `Lanchonete A ${run}`);
  assert(slugA.startsWith('lanchonete-a-'), `slug gerado: ${slugA}`);
  await shot(a, 'dashboard');
  await a.getByRole('button', { name: 'Publicar cardápio' }).click();
  assert(await visible(a.getByText('Confirme seu e-mail antes de publicar')), 'publicação exige e-mail confirmado');
  await a.goto(lastLink('verificar-email', emailA));
  assert(await visible(a.getByText('E-mail confirmado')), 'link de verificação funciona');
  await a.goto(`${BASE}/dashboard`);
  await a.getByRole('button', { name: 'Publicar cardápio' }).click();
  await a.getByText('Cardápio publicado.').waitFor();
  assert(true, 'cardápio publicado');
  const pub = await anon.goto(`${BASE}/loja/${slugA}`);
  assert(pub?.status() === 200 && await visible(anon.getByRole('heading', { name: `Lanchonete A ${run}` })), 'cardápio público acessível');
  await shot(anon, 'loja-publica');

  console.log('Lanchonete B: conta independente e isolamento');
  const ctxB = await browser.newContext();
  const b = await ctxB.newPage();
  await signup(b, 'loja-b');
  const slugB = await createStore(b, `Lanchonete B ${run}`);
  const previewOther = await b.goto(`${BASE}/loja/${slugA}?previa=1`);
  assert(previewOther?.status() === 200, 'B vê A só porque A está publicada');
  await a.goto(`${BASE}/loja/${slugB}?previa=1`);
  assert(await visible(a.getByText('Página não encontrada')), 'A não vê a prévia da loja não publicada de B');
  const anonB = await anon.goto(`${BASE}/loja/${slugB}`);
  assert(anonB?.status() === 404, 'loja não publicada retorna 404 para visitantes');
  await b.goto(`${BASE}/dashboard/configuracoes`);
  const [storeA] = await platform(tx => tx`SELECT id FROM stores WHERE slug = ${slugA}`);
  await b.locator('input[name=storeId]').evaluate((el, id) => ((el as HTMLInputElement).value = id), storeA.id);
  await b.getByLabel('Nome fantasia').fill('Invadida');
  await b.getByRole('button', { name: 'Salvar alterações' }).click();
  assert(await visible(b.getByText('Loja não encontrada.')), 'B não altera a loja de A trocando o id no formulário');
  const [nameA] = await platform(tx => tx`SELECT name FROM stores WHERE id = ${storeA.id}`);
  assert(nameA.name === `Lanchonete A ${run}`, 'loja de A continua intacta');
  const adminDenied = await b.goto(`${BASE}/admin`);
  assert(adminDenied?.url().endsWith('/dashboard'), 'usuário comum não entra no /admin');

  console.log('Superadministrador com MFA');
  const ctxAdm = await browser.newContext();
  const adm = await ctxAdm.newPage();
  const emailAdm = await signup(adm, 'admin');
  await sql`UPDATE users SET platform_role = 'superadmin' WHERE email = ${emailAdm}`;
  await adm.goto(`${BASE}/admin`);
  await adm.waitForURL('**/admin/mfa');
  await shot(adm, 'mfa');
  const secret = (await adm.locator('code').innerText()).trim();
  await adm.getByLabel('Código de 6 dígitos').fill('000000');
  await adm.getByRole('button', { name: 'Verificar' }).click();
  assert(await visible(adm.getByText('Código incorreto')), 'código errado é recusado');
  await adm.getByLabel('Código de 6 dígitos').fill(totp(secret));
  await adm.getByRole('button', { name: 'Verificar' }).click();
  await adm.waitForURL(`${BASE}/admin`);
  assert(await visible(adm.getByText('Visão geral da plataforma')), 'MFA ativado e painel liberado');
  await shot(adm, 'admin');
  console.log('Taxas por percentual');
  await adm.goto(`${BASE}/admin/comissoes`);
  const form = adm.locator('form', { hasText: 'Criar perfil' });
  await form.getByLabel('Nome do perfil').fill(`Rede ${run}`);
  await form.getByLabel('Por faixa de faturamento mensal').check();
  await form.getByLabel('Percentual da faixa 1').fill('6');
  await form.getByLabel('Início da faixa 2 (R$)').fill('10000,00');
  await form.getByLabel('Percentual da faixa 2').fill('4');
  await form.getByLabel('Mínimo por pedido (R$)').fill('0,50');
  await form.getByRole('button', { name: 'Criar perfil' }).click();
  assert(await visible(adm.getByText(`6% de R$ 0,00 a R$ 10.000,00; 4% acima de R$ 10.000,00`)), 'perfil por faixas criado no admin');
  await shot(adm, 'admin-comissoes');
  await adm.goto(`${BASE}/admin/estabelecimentos?q=${slugA}`);
  const rowA = adm.locator('tr', { hasText: `Lanchonete A ${run}` });
  await rowA.getByLabel('Perfil de taxa').selectOption({ label: `Rede ${run}` });
  await rowA.getByRole('button', { name: 'Salvar taxa' }).click();
  assert(await visible(rowA.getByText('Taxa atualizada.')), 'perfil atribuído à Lanchonete A');
  await a.goto(`${BASE}/dashboard/cobranca`);
  assert(await visible(a.getByText('6% de R$ 0,00 a R$ 10.000,00')), 'dono da loja A vê a própria taxa');
  await shot(a, 'cobranca');
  await b.goto(`${BASE}/dashboard/cobranca`);
  assert(await visible(b.getByText('5% dos produtos de cada pedido')), 'loja B continua com a taxa padrão');
  await adm.goto(`${BASE}/admin/estabelecimentos?q=${slugA}`);
  const row = adm.locator('tr', { hasText: `Lanchonete A ${run}` });
  await row.getByRole('button', { name: 'Suspender' }).click();
  await row.getByLabel('Motivo').fill('Teste automatizado de suspensão');
  await row.getByRole('button', { name: 'Confirmar suspensão' }).click();
  await adm.getByText('Estabelecimento suspenso.').waitFor();
  await shot(adm, 'admin-estabelecimentos');
  const suspended = await anon.goto(`${BASE}/loja/${slugA}`);
  assert(suspended?.status() === 404, 'loja suspensa sai do ar');
  await a.goto(`${BASE}/dashboard`);
  assert(await visible(a.getByText('Este estabelecimento está suspenso')), 'dono vê o aviso de suspensão');
  await adm.goto(`${BASE}/admin/auditoria`);
  assert(await visible(adm.getByText('tenant.suspenso').first()), 'suspensão registrada na auditoria');

  console.log('Recuperação de senha');
  const r = await browser.newPage();
  await r.goto(`${BASE}/recuperar-senha`);
  await r.getByLabel('E-mail da conta').fill(emailA);
  await r.getByRole('button', { name: 'Enviar link' }).click();
  await r.getByText('Se houver uma conta').waitFor();
  await r.goto(lastLink('redefinir-senha', emailA));
  await r.getByLabel('Nova senha', { exact: true }).fill('outra-senha-456');
  await r.getByLabel('Confirme a nova senha').fill('outra-senha-456');
  await r.getByRole('button', { name: 'Salvar nova senha' }).click();
  await r.waitForURL('**/login?senha=redefinida');
  await r.getByLabel('E-mail').fill(emailA);
  await r.getByLabel('Senha').fill('outra-senha-456');
  await r.getByRole('button', { name: 'Entrar' }).click();
  await r.waitForURL('**/dashboard');
  assert(true, 'senha redefinida e login com a nova senha');
  await a.reload();
  assert(a.url().includes('/login'), 'sessões antigas encerradas após a troca de senha');

  console.log('Celular');
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await phone.goto(BASE);
  await shot(phone, 'landing-celular');
  console.log('\nTodos os passos do fluxo principal passaram.');
} finally {
  await browser.close();
  await sql.end();
}
