/**
 * Captura telas REAIS do sistema (rodando local, com a loja fictícia de demo.ts).
 * Saída: public/telas/*.png + telas.json (tamanhos e posições dos elementos destacados).
 * Uso: BASE=http://localhost:3100 npx tsx capturas/capturar.ts
 */
import { chromium, type Locator, type Page } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { FakeWhatsapp, incoming } from '../../tests/support/fake-whatsapp';

const BASE = process.env.BASE ?? 'http://localhost:3100';
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(BASE)) throw new Error('As capturas só rodam no sistema local, nunca em produção.');
const OUT = join(import.meta.dirname, '../public/telas'); mkdirSync(OUT, { recursive: true });
const LOJA = 'burger-modelo';
const mapa: Record<string, { w: number; h: number; dpr: number; focos: Record<string, { x: number; y: number; w: number; h: number }> }> = {};

async function tela(p: Page, nome: string, focos: Record<string, Locator> = {}, inteira = false) {
  await p.addStyleTag({ content: '*{caret-color:transparent!important} ::-webkit-scrollbar{display:none} nextjs-portal{display:none}' });
  await p.waitForTimeout(350);
  const dpr = await p.evaluate(() => devicePixelRatio), sy = inteira ? await p.evaluate(() => scrollY) : 0;
  const f: (typeof mapa)[string]['focos'] = {};
  for (const [k, l] of Object.entries(focos)) { const b = await l.first().boundingBox().catch(() => null); if (b) f[k] = { x: b.x, y: b.y + sy, w: b.width, h: b.height }; else console.warn(`  ! ${nome}: foco "${k}" não encontrado`); }
  await p.screenshot({ path: `${OUT}/${nome}.png`, fullPage: inteira, animations: 'disabled' });
  const v = p.viewportSize()!;
  const h = inteira ? await p.evaluate(() => document.documentElement.scrollHeight) : v.height;
  mapa[nome] = { w: v.width, h, dpr, focos: f };
  console.log('  ✓ ' + nome);
}

const browser = await chromium.launch();
const base = { locale: 'pt-BR', timezoneId: 'America/Araguaina', baseURL: BASE } as const;
const cel = { ...base, viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true };
const pc = { ...base, viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 };
const fake = await new FakeWhatsapp().start(3198);
try {
  // Dono entra uma vez; a sessão vale para o painel no celular e no computador.
  const ctx = await browser.newContext(pc);
  const a = await ctx.newPage();
  await a.goto('/login');
  await a.getByLabel('E-mail').fill('demo@exemplo.test');
  await a.getByLabel('Senha', { exact: true }).fill('demo-senha-123');
  await a.getByRole('button', { name: /^Entrar$/ }).click();
  const aceite = a.getByRole('button', { name: 'Aceitar e continuar' });
  await aceite.or(a.getByRole('link', { name: 'Pedidos' })).first().waitFor();
  if (await aceite.isVisible()) { // usuário fictício, no banco local
    await a.getByRole('checkbox').check(); await a.getByRole('button', { name: 'Aceitar e continuar' }).click(); await a.waitForURL('**/dashboard**');
  }
  const sessao = await ctx.storageState();
  const mctx = await browser.newContext({ ...cel, storageState: sessao });
  const m = await mctx.newPage();

  await a.goto('/dashboard/pedidos'); await tela(a, 'pc-pedidos-antes');
  await m.goto('/dashboard/pedidos'); await tela(m, 'cel-pedidos-antes');

  console.log('Cliente faz um pedido');
  const c = await (await browser.newContext(cel)).newPage();
  await c.goto(`/loja/${LOJA}`);
  const xb = c.getByRole('button', { name: /^X-Burger da Casa/ });
  await tela(c, 'cardapio', { produto: xb });
  await tela(c, 'cardapio-inteiro', {}, true);
  await c.getByRole('heading', { name: 'Hambúrgueres' }).first().evaluate(e => window.scrollTo(0, e.getBoundingClientRect().top + scrollY - 190));
  await tela(c, 'cardapio-produtos', { produto: c.getByRole('button', { name: /^X-Burger da Casa/ }).last() });
  await c.getByRole('button', { name: /^X-Burger da Casa/ }).last().click();
  const dlg = c.getByRole('dialog');
  await dlg.getByText('Ao ponto').click(); await tela(c, 'produto-antes', { bacon: dlg.getByText('Bacon') });
  await dlg.getByText('Bacon').click();
  await tela(c, 'produto', { adicionar: dlg.getByRole('button', { name: /^Adicionar/ }), bacon: dlg.getByText('Bacon') });
  await dlg.getByRole('button', { name: /^Adicionar/ }).click();
  await c.getByRole('button', { name: /^Refrigerante/ }).first().click();
  await dlg.getByRole('button', { name: /^Adicionar/ }).click();
  const ver = c.getByRole('link', { name: /Ver carrinho/ }); await ver.waitFor(); await c.waitForTimeout(3500);
  await tela(c, 'cardapio-carrinho', { carrinho: ver });
  await ver.click();
  await c.getByRole('link', { name: 'Criar conta', exact: true }).click();
  await c.waitForURL('**/conta/criar**');
  await c.getByLabel('Seu nome').fill('Marina (demo)');
  await c.getByLabel('E-mail').fill(`marina-${Date.now()}@cliente.test`);
  await c.getByLabel('WhatsApp (com DDD)').fill('63900000001');
  await c.getByLabel('Senha', { exact: true }).fill('senha-cliente-123');
  await c.getByLabel('Confirme a senha').fill('senha-cliente-123');
  await c.getByRole('checkbox', { name: /li e aceito os termos de uso do cliente/ }).check();
  await c.getByRole('button', { name: 'Criar conta e continuar' }).click();
  await c.waitForURL('**/finalizar');
  const bairro = c.getByLabel('Bairro');
  await bairro.selectOption((await bairro.locator('option', { hasText: 'Centro' }).getAttribute('value'))!);
  await c.getByLabel('Rua').fill('Rua Exemplo'); await c.getByLabel('Número').fill('100');
  await c.getByText('Pix', { exact: true }).click();
  const enviar = c.getByRole('button', { name: /^Enviar pedido/ });
  await tela(c, 'finalizar', { enviar }, true);
  await enviar.scrollIntoViewIfNeeded(); await tela(c, 'finalizar-fim', { enviar });
  await enviar.click();
  await c.waitForURL('**/pedido/**?novo=1', { timeout: 20000 });
  const wa = c.getByRole('link', { name: 'Enviar pedido no WhatsApp' }); await wa.waitFor();
  await tela(c, 'pedido-recebido', { whatsapp: wa });
  const href = (await wa.getAttribute('href'))!;
  writeFileSync(`${OUT}/mensagem-whatsapp.txt`, decodeURIComponent(href.split('?text=')[1]).replace(/ /g, ' '));

  console.log('O pedido chega no painel');
  const novo = (p: Page) => p.getByText(/Pedido novo!/).first();
  await novo(a).waitFor({ timeout: 25000 });
  await tela(a, 'pc-pedidos-novo', { aviso: novo(a), pedido: a.locator('[data-testid^="pedido-"]') });
  await novo(m).waitFor({ timeout: 25000 });
  await tela(m, 'cel-pedidos-novo', { aviso: novo(m) });
  await tela(m, 'cel-pedidos-novo-inteiro', { pedido: m.locator('[data-testid^="pedido-"]') }, true);

  console.log('Robô do WhatsApp (servidor local no lugar da Meta)');
  const phoneId = '770000000001', token = 'token-demo-abcdefghijklmnop', secret = 'abcdef0123456789abcdef0123456789';
  fake.addNumber(phoneId, token, '+55 63 90000-0000', 'Burger Modelo');
  await a.goto('/dashboard/whatsapp');
  const form = a.getByTestId('form-whatsapp');
  if (await form.getByRole('button', { name: 'Conectar WhatsApp' }).count()) {
    await form.getByLabel('Identificação do número (Phone number ID)').fill(phoneId);
    await form.getByLabel('Token de acesso permanente').fill(token);
    await form.getByLabel('Chave secreta do app (App secret)').fill(secret);
    await form.getByRole('button', { name: 'Conectar WhatsApp' }).click();
    await a.getByTestId('url-webhook').waitFor();
  }
  const hook = new URL((await a.getByTestId('url-webhook').textContent())!).pathname;
  const verify = (await a.getByTestId('token-verificacao').textContent())!;
  await fetch(`${BASE}${hook}?hub.mode=subscribe&hub.verify_token=${encodeURIComponent(verify)}&hub.challenge=1`);
  for (const msg of [{ text: 'Oi! Vocês estão abertos?' }, { button: 'cardapio' }]) {
    const i = incoming(phoneId, secret, '5563900000001', msg, { name: 'Marina (demo)' });
    await fetch(`${BASE}${hook}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': i.signature }, body: i.raw });
  }
  await m.goto('/dashboard/atendimento'); await m.getByRole('link', { name: /Marina/ }).first().click(); await m.waitForTimeout(800);
  await tela(m, 'cel-atendimento'); await tela(m, 'cel-atendimento-inteiro', {}, true);

  console.log('Gestão');
  for (const [nome, rota] of [['inicio', ''], ['cozinha', '/cozinha'], ['estoque', '/estoque'], ['caixa', '/caixa'], ['financeiro', '/financeiro'], ['relatorios', '/relatorios?periodo=30d'], ['entregas', '/entregas'], ['pdv', '/pdv'], ['cardapio-painel', '/cardapio']] as const) {
    await Promise.all([a.goto(`/dashboard${rota}`), m.goto(`/dashboard${rota}`)]);
    await tela(a, `pc-${nome}`);
    await tela(m, `cel-${nome}`, {}, true);
  }
} finally {
  writeFileSync(`${OUT}/telas.json`, JSON.stringify(mapa, null, 1));
  await browser.close(); await fake.stop();
}
