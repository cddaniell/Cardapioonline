/**
 * Central de IA no navegador: origem da campanha até o cadastro, tarefa simulada de ponta a ponta,
 * botão de emergência, calendário, comercial, memória, resultados e acessibilidade (celular e computador).
 */
import { chromium, devices, type Page } from 'playwright';
import postgres from 'postgres';
import { AxeBuilder } from '@axe-core/playwright';
import { totp } from '../../src/server/auth/totp';

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:3100';
const SHOTS = process.env.E2E_SCREENSHOTS;
const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
const platform = <T,>(fn: (tx: postgres.TransactionSql) => Promise<T>) => sql.begin(async tx => { await tx`SELECT set_config('app.scope', 'platform', true)`; return fn(tx); }) as Promise<T>;
const run = Date.now().toString(36);
function ok(c: unknown, m: string): asserts c { if (!c) throw new Error('FALHOU: ' + m); console.log('  ✓ ' + m); }
let step = 0;
const shot = async (p: Page, n: string) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/central-${String(++step).padStart(2, '0')}-${n}.png`, fullPage: true }); };
const seen = (l: ReturnType<Page['getByText']>, timeout = 10000) => l.filter({ visible: true }).first().waitFor({ timeout }).then(() => true, () => false);
const phone = { ...devices['iPhone 13'], locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', reducedMotion: 'reduce' as const };

async function check(p: Page, name: string) {
  await p.waitForTimeout(400); // a mensagem de retorno termina de aparecer
  const r = await new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const bad = r.violations.filter(v => v.impact === 'serious' || v.impact === 'critical');
  ok(!bad.length, `${name}: sem problema sério de acessibilidade${bad.map(v => ` [${v.id}: ${v.nodes[0].html.slice(0, 160)}]`).join('')}`);
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${name}: cabe na tela`);
}

const browser = await chromium.launch();
try {
  await platform(async tx => { await tx`DELETE FROM platform_settings WHERE key = 'central_ia'`; await tx`DELETE FROM content_posts`; });
  const ctx = await browser.newContext(phone);
  const p = await ctx.newPage();
  const errors: string[] = [];
  p.on('pageerror', e => errors.push(e.message));

  console.log('Origem da campanha');
  await p.goto(`${BASE}/?utm_source=instagram&utm_medium=post&utm_campaign=lancamento-esgotado`);
  await p.waitForLoadState('networkidle');
  await p.locator('header a[href="/cadastro"]').click();
  await p.waitForURL('**/cadastro?**utm_campaign=lancamento-esgotado**');
  ok(!(await ctx.cookies()).length, 'a campanha chega ao cadastro sem criar cookie');
  const email = `central-${run}@exemplo.test`;
  await p.getByLabel('Nome completo').fill('Dona da Plataforma');
  await p.getByLabel('E-mail').fill(email);
  await p.getByLabel('Telefone').fill('(11) 98888-7777');
  await p.getByLabel('WhatsApp').fill('11988887777');
  await p.getByLabel('Senha', { exact: true }).fill('senha-forte-123');
  await p.getByLabel('Confirme a senha').fill('senha-forte-123');
  await p.getByRole('checkbox').check();
  await p.getByRole('button', { name: 'Criar conta' }).click();
  await p.waitForURL('**/onboarding**');
  const [src] = await platform(tx => tx`SELECT s.source, s.campaign FROM signup_sources s JOIN users u ON u.id = s.user_id WHERE u.email = ${email}`);
  ok(src?.source === 'instagram' && src.campaign === 'lancamento-esgotado', 'a conta guarda a origem');

  console.log('Acesso');
  await p.goto(`${BASE}/admin/central-ia`);
  ok(!p.url().includes('/central-ia'), 'quem não é administrador não entra');
  await platform(tx => tx`UPDATE users SET platform_role = 'superadmin' WHERE email = ${email}`);
  await p.goto(`${BASE}/admin/central-ia`);
  await p.waitForURL('**/admin/mfa');
  await p.getByLabel('Código de 6 dígitos').fill(totp((await p.locator('code').innerText()).trim()));
  await p.getByRole('button', { name: 'Verificar' }).click();
  await p.waitForURL(`${BASE}/admin`);
  await p.goto(`${BASE}/admin/central-ia`);
  ok(await p.getByTestId('agentes').locator('> li').count() === 17, 'mostra os 17 agentes');
  ok(await seen(p.getByText('Modo de teste: respostas simuladas, sem custo')), 'começa em modo de teste');
  await check(p, 'Equipe');
  await shot(p, 'equipe-celular');

  console.log('Tarefa de ponta a ponta');
  await p.getByLabel('Título').fill('Reel do esgotado');
  await p.getByLabel('O que você quer').fill('Mostrar como marcar um produto esgotado.');
  await p.getByRole('button', { name: 'Entregar à equipe' }).click();
  await p.waitForURL('**/central-ia/tarefas/**');
  await p.getByRole('button', { name: 'Parar tudo' }).click();
  ok(await seen(p.getByText('Equipe parada')), 'botão de emergência para a equipe');
  await p.getByRole('button', { name: 'Executar agora' }).click();
  ok(await seen(p.getByText('A equipe está parada. Retome para continuar.')), 'parada, nada executa');
  await p.getByRole('button', { name: 'Retomar equipe' }).click();
  ok(await seen(p.getByText('Equipe ativa')), 'equipe retomada');
  await p.getByRole('button', { name: 'Executar agora' }).click();
  ok(await seen(p.getByText('Sua decisão'), 20000), 'as quatro etapas rodam e a entrega espera o dono');
  ok(await p.getByTestId('conversa').locator('article').count() === 4, 'conversa com as quatro mensagens');
  await check(p, 'Tarefa');
  await shot(p, 'tarefa-celular');
  await p.getByRole('button', { name: 'Rejeitar' }).click();
  ok(await seen(p.getByText('Escreva o motivo')), 'rejeitar pede motivo');
  await p.getByRole('button', { name: 'Aprovar', exact: true }).click();
  ok(await seen(p.getByText('Aprovada')), 'aprovada');

  console.log('Calendário');
  await p.goto(`${BASE}/admin/central-ia/calendario`);
  await p.getByLabel('Data do primeiro post').fill('2027-01-05');
  await p.getByRole('button', { name: 'Pôr no calendário' }).click();
  ok(await seen(p.getByTestId('calendario').getByText('Um pedido chegando no painel, do link à cozinha')), 'plano de 30 dias importado');
  const first = p.getByTestId('calendario').locator('li').first();
  await first.getByText('Ver e editar').click();
  ok(await first.getByLabel('Data e hora (Brasília)').inputValue() === '2027-01-05T10:00', 'horário de Brasília certo no formulário');
  await first.getByLabel('Aprovar este texto para publicação').check();
  await first.getByRole('button', { name: 'Salvar' }).click();
  ok(await seen(first.getByText('Aprovado', { exact: true })), 'post aprovado');
  await check(p, 'Calendário');
  await shot(p, 'calendario-celular');

  console.log('Comercial');
  await p.goto(`${BASE}/admin/central-ia/comercial`);
  await p.locator('main details').first().evaluate(d => { (d as HTMLDetailsElement).open = true; });
  const form = p.locator('main form').filter({ has: p.getByRole('button', { name: 'Cadastrar interessado' }) });
  await form.getByLabel('Estabelecimento').fill(`Pizzaria ${run}`);
  await form.getByLabel('WhatsApp').fill('123');
  await p.getByRole('button', { name: 'Cadastrar interessado' }).click();
  ok(await seen(p.getByText('Telefone com DDD.')) && await form.getByLabel('Estabelecimento').inputValue() === `Pizzaria ${run}`, 'erro explica o problema e mantém o que foi digitado');
  await form.getByLabel('WhatsApp').fill(`(63) 9${String(Date.now()).slice(-8)}`);
  await p.getByLabel('A pessoa procurou a NextMenu ou autorizou o contato').check();
  await p.getByRole('button', { name: 'Cadastrar interessado' }).click();
  await p.getByTestId('funil').getByRole('link', { name: new RegExp(run) }).click();
  await p.waitForURL('**/comercial/*');
  await p.getByLabel('Nova etapa').selectOption('qualificado');
  await p.getByRole('button', { name: 'Mudar etapa' }).click();
  ok(await seen(p.getByText('Novo interessado → Qualificado')), 'etapa muda e fica no histórico');
  await check(p, 'Interessado');
  await shot(p, 'interessado-celular');

  console.log('Memória e resultados');
  await p.goto(`${BASE}/admin/central-ia/memoria`);
  await p.getByText('Ensinar algo à equipe').click();
  await p.getByLabel('Título').first().fill('Tom de voz');
  await p.getByLabel('Conteúdo').first().fill('Falar simples, como numa conversa de balcão.');
  await p.getByRole('button', { name: 'Guardar' }).click();
  ok(await seen(p.getByText('versão 1')), 'memória guardada');
  await check(p, 'Memória');
  await p.goto(`${BASE}/admin/central-ia/resultados`);
  ok(await seen(p.getByRole('cell', { name: 'lancamento-esgotado' })), 'conta aparece na campanha certa');
  ok(await seen(p.getByTestId('conexoes').getByText('Indisponível').first()), 'conexão que não existe aparece como indisponível');
  await check(p, 'Resultados');
  await shot(p, 'resultados-celular');

  console.log('Computador, tema escuro');
  const desk = await browser.newContext({ viewport: { width: 1366, height: 900 }, colorScheme: 'dark', reducedMotion: 'reduce', locale: 'pt-BR', storageState: await ctx.storageState() });
  const d = await desk.newPage();
  for (const [path, name] of [['', 'equipe'], ['/conversas', 'conversas'], ['/comercial', 'comercial'], ['/calendario', 'calendario']]) {
    await d.goto(`${BASE}/admin/central-ia${path}`);
    await check(d, `${name} no computador`);
    await shot(d, `${name}-computador`);
  }
  ok(!errors.length, `sem erro de JavaScript${errors.join(' ')}`);
  console.log('Central de IA: tudo certo.');
} finally { await browser.close(); await sql.end(); }
