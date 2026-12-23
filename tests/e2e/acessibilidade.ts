/**
 * Acessibilidade e política de conteúdo (CSP): passa o axe (WCAG 2 A/AA) nas telas principais do cliente e do painel,
 * em celular, e falha se houver problema sério ou crítico, ou se o navegador bloquear algo pela CSP.
 */
import { chromium, devices, type Browser, type Page } from 'playwright';
import postgres from 'postgres';
import { AxeBuilder } from '@axe-core/playwright';

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:3100';
const SHOTS = process.env.E2E_SCREENSHOTS;
const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
const platform = <T,>(fn: (tx: postgres.TransactionSql) => Promise<T>) => sql.begin(async tx => { await tx`SELECT set_config('app.scope', 'platform', true)`; return fn(tx); }) as Promise<T>;
const run = Date.now().toString(36);
function ok(c: unknown, m: string): asserts c { if (!c) throw new Error('FALHOU: ' + m); console.log('  ✓ ' + m); }
let step = 0;
const shot = async (p: Page, n: string) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/a11y-${String(++step).padStart(2, '0')}-${n}.png`, fullPage: true }); };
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


async function audit(p: Page, name: string, problems: string[]) {
  await p.waitForLoadState('networkidle').catch(() => {});
  const r = await new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const bad = r.violations.filter(v => v.impact === 'serious' || v.impact === 'critical');
  for (const v of bad) problems.push(`${name}: [${v.id}] ${v.help} — ${v.nodes.slice(0, 3).map(n => n.target.join(' ')).join(' | ')}`);
  ok(true, `${name}: ${bad.length} problema(s) sério(s)`);
}

await sql`DELETE FROM rate_limits`;
const browser = await chromium.launch();
const problems: string[] = [];
const csp: string[] = [];
try {
  const { page: a, store } = await signupWithStore(browser, 'a11y');
  const watch = (p: Page) => p.on('console', m => { if (/Content Security Policy|Refused to/i.test(m.text())) csp.push(`${p.url()}: ${m.text()}`); });
  watch(a);
  await platform(tx => tx`UPDATE stores SET is_published = true WHERE id = ${store.id}`);
  const head = await (await a.request.get(`${BASE}/`)).headers();
  ok(/frame-ancestors 'none'/.test(head['content-security-policy'] ?? ''), 'CSP enviada pelo servidor');

  // Cliente (sem login)
  const c = await (await browser.newContext(phone)).newPage();
  watch(c);
  for (const [path, name] of [['/', 'início do site'], ['/login', 'entrar'], ['/cadastro', 'cadastro'], ['/cadastro?plano=profissional', 'cadastro com plano'], ['/precos', 'preços'],
    ['/termos', 'termos de uso'], ['/termos-cliente', 'termos do cliente'], ['/conta/criar', 'criar conta de cliente'], ['/conta/entrar', 'entrar na conta de cliente'], ['/privacidade', 'política de privacidade'], [`/loja/${store.slug}`, 'cardápio da loja']] as const) {
    await c.goto(`${BASE}${path}`);
    await audit(c, name, problems);
  }
  await c.getByRole('button', { name: /^X-Burguer/ }).click();
  await audit(c, 'ficha do produto', problems);
  await c.getByRole('dialog').getByRole('button', { name: /^Adicionar/ }).click();
  await c.getByRole('link', { name: /Ver carrinho/ }).click();
  await entrarParaPedir(c);
  await audit(c, 'finalizar pedido', problems);
  await c.goto(`${BASE}/conta`);
  await audit(c, 'minha conta de cliente', problems);

  const menuToggle = a.getByRole('button', { name: 'Abrir menu' });
  await menuToggle.click();
  const menu = a.getByRole('dialog', { name: 'Navegação do painel' });
  await menu.waitFor();
  ok(await menu.getByRole('link', { name: 'Pedidos', exact: true }).isVisible(), 'menu móvel tem rótulos e links');
  await a.keyboard.press('Escape');
  await menu.waitFor({ state: 'hidden' });
  ok(await menuToggle.evaluate(el => el === document.activeElement), 'Escape devolve foco ao botão de menu');
  await a.getByLabel('Aparência', { exact: true }).click();
  const accent = a.getByLabel('Cor de destaque').filter({ visible: true });
  ok(await accent.locator('option').count() === 6, 'laranja e cinco cores alternativas');
  await accent.selectOption('violeta');
  await a.reload();
  ok(await a.locator('html').getAttribute('data-accent') === 'violeta', 'cor escolhida persiste ao recarregar');
  await a.getByLabel('Aparência', { exact: true }).click();
  await a.getByRole('button', { name: 'Alternar modo claro ou escuro' }).click();
  ok(!(await a.locator('html').getAttribute('class'))?.includes('dark'), 'modo claro acessível pelo painel');
  await a.getByRole('button', { name: 'Alternar modo claro ou escuro' }).click();
  await a.getByLabel('Aparência', { exact: true }).click();
  await a.emulateMedia({ reducedMotion: 'reduce' });
  await menuToggle.click();
  ok(await menu.evaluate(el => getComputedStyle(el).animationName) === 'none', 'gaveta respeita movimento reduzido');
  await a.keyboard.press('Escape');

  // Painel
  for (const [path, name] of [['/dashboard', 'visão geral'], ['/dashboard/pedidos', 'pedidos'], ['/dashboard/pdv', 'PDV'], ['/dashboard/caixa', 'caixa'],
    ['/dashboard/cozinha', 'cozinha'], ['/dashboard/cardapio', 'cardápio (painel)'], ['/dashboard/configuracoes', 'configurações'], ['/dashboard/relatorios', 'relatórios'],
    ['/dashboard/cobranca', 'plano e cobrança']] as const) {
    await a.goto(`${BASE}${path}`);
    await audit(a, name, problems);
  }
  await shot(a, 'fim');
  if (csp.length) console.log(csp.join('\n'));
  if (problems.length) console.log(problems.join('\n'));
  ok(csp.length === 0, 'nenhum bloqueio da CSP');
  ok(problems.length === 0, 'nenhum problema sério de acessibilidade');
  console.log('acessibilidade: tudo certo');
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
