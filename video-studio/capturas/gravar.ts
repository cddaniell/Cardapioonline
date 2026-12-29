/**
 * Grava o sistema REAL em movimento (rodando local, com a loja fictícia de demo.ts). Nada toca em produção.
 * Saída: public/gravacoes/*.mp4 (30 fps, H.264) + gravacoes.json (tamanho e marcas de tempo de cada ação).
 * Uso: bash capturas/capturar.sh gravar   (DEMO_LOJA=loupizza, hamburgueria, acaiteria… grava em public/gravacoes/<loja>)
 */
import { chromium, type CDPSession, type Locator, type Page } from 'playwright';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LOJAS } from './lojas/lojas';
import { FakeWhatsapp, incoming } from '../../tests/support/fake-whatsapp';
import { FakeAnthropic } from '../../tests/support/fake-anthropic';

const BASE = process.env.BASE ?? 'http://localhost:3100';
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(BASE)) throw new Error('As gravações só rodam no sistema local, nunca em produção.');
const LOU = process.env.DEMO_LOJA === 'loupizza', OUT = join(import.meta.dirname, '../public/gravacoes'), DE = process.env.DEMO_LOJA, SUB = DE ? `${DE}/` : '', X = LOJAS[DE ?? ''];
const L = X ? { slug: X.slug, nome: X.nome, ...X.gravar, bairro: 'Centro', pagar: 'Pix' } : LOU ? { slug: 'loupizza', nome: 'Lou Pizza', secao: 'Pizzas tradicionais', produto: /^Calabresa/, passos: ['M (6 fatias)', 'Borda catupiry'], bairro: 'Taquaralto', pagar: 'Cartão (maquininha)' }
  : { slug: 'burger-modelo', nome: 'Burger Modelo', secao: 'Hambúrgueres', produto: /^X-Burger da Casa/, passos: ['Ao ponto', 'Bacon'], bairro: 'Centro', pagar: 'Pix' };
const LOJA = L.slug; mkdirSync(join(OUT, SUB), { recursive: true });
const mapa: Record<string, { w: number; h: number; dpr: number; dur: number; marcas: Record<string, number> }> = existsSync(join(OUT, 'gravacoes.json')) ? JSON.parse(readFileSync(join(OUT, 'gravacoes.json'), 'utf8')) : {};
/** Para refazer só algumas: SO=robo-responde,cozinha */
const SO = process.env.SO?.split(','), quer = (n: string) => !SO || SO.includes(n);
const espera = (ms: number) => new Promise(r => setTimeout(r, ms));

/** Grava a página pelo próprio navegador, na densidade da tela, e monta um MP4 de quadros constantes. */
async function gravar(p: Page, nome: string, dpr: number, acao: (marca: (n: string) => void) => Promise<void>) {
  const dir = mkdtempSync(join(tmpdir(), 'grav-')), v = p.viewportSize()!, q: { f: string; t: number }[] = [], marcas: Record<string, number> = {};
  const cdp: CDPSession = await p.context().newCDPSession(p);
  cdp.on('Page.screencastFrame', e => { const f = join(dir, `${q.length}.jpg`); writeFileSync(f, Buffer.from(e.data, 'base64')); q.push({ f, t: e.metadata.timestamp! }); void cdp.send('Page.screencastFrameAck', { sessionId: e.sessionId }).catch(() => {}); });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: v.width * dpr, maxHeight: v.height * dpr, everyNthFrame: 1 });
  const t0 = Date.now() / 1000; await acao(n => { marcas[n] = Math.round((Date.now() / 1000 - t0) * 100) / 100; });
  const t1 = Date.now() / 1000; await cdp.send('Page.stopScreencast'); await espera(150);
  if (!quer(nome)) { rmSync(dir, { recursive: true, force: true }); return; }
  const lista = q.map((x, i) => `file '${x.f}'\nduration ${Math.max(0.001, (q[i + 1]?.t ?? t1) - (i ? x.t : Math.min(x.t, t0))).toFixed(4)}`).join('\n') + `\nfile '${q.at(-1)!.f}'\n`;
  writeFileSync(join(dir, 'l.txt'), lista);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', join(dir, 'l.txt'), '-vf', `fps=30,scale=${v.width * dpr}:${v.height * dpr}:flags=lanczos,format=yuv420p`, '-c:v', 'libx264', '-crf', '17', '-preset', 'fast', '-g', '15', '-movflags', '+faststart', join(OUT, `${SUB}${nome}.mp4`)]);
  mapa[SUB + nome] = { w: v.width, h: v.height, dpr, dur: Math.round((t1 - t0) * 100) / 100, marcas }; rmSync(dir, { recursive: true, force: true }); console.log(`  ✓ ${nome}: ${(t1 - t0).toFixed(1)} s, ${q.length} quadros`);
}
// O tsx embrulha funções com __name, que não existe dentro da página.
const limpa = async (p: Page) => { await p.evaluate('globalThis.__name = f => f'); await p.addStyleTag({ content: '*{caret-color:transparent!important} ::-webkit-scrollbar{display:none} nextjs-portal{display:none} .toque-demo{position:fixed;z-index:2147483647;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;background:rgba(255,100,28,.35);border:2.5px solid #FF641C;pointer-events:none;animation:toque .55s ease-out forwards}@keyframes toque{0%{transform:scale(.4);opacity:0}25%{transform:scale(1);opacity:1}100%{transform:scale(1.5);opacity:0}}' }); };
/** Toque visível: um anel laranja no ponto certo e depois o clique de verdade. */
async function tocar(p: Page, l: Locator, depois = 500) {
  await l.scrollIntoViewIfNeeded(); const b = (await l.boundingBox())!;
  await p.evaluate(([x, y]) => { const d = document.createElement('div'); d.className = 'toque-demo'; d.style.left = `${x}px`; d.style.top = `${y}px`; document.body.append(d); (document.querySelector('dialog[open]') ?? document.body).append(d); setTimeout(() => d.remove(), 600); }, [b.x + b.width / 2, b.y + b.height / 2]);
  await espera(170); await l.click(); await espera(depois);
}
// O endereço local de teste vira um texto neutro antes de aparecer: não é um link real e não pode parecer um.
const semLocal = () => { const troca = (r: Node) => { const w = document.createTreeWalker(r, 4); for (let n: Node | null = r.nodeType === 3 ? r : w.nextNode(); n; n = w.nextNode()) if (n.nodeValue!.includes('localhost:')) n.nodeValue = n.nodeValue!.replace(/(https?:\/\/)?localhost:\d+/g, 'link-da-sua-loja'); }; new MutationObserver(l => l.forEach(m => { if (m.type === 'characterData') troca(m.target); else m.addedNodes.forEach(troca); })).observe(document, { subtree: true, childList: true, characterData: true }); };
const rolar = (p: Page, ate: number, ms: number) => p.evaluate(([ate, ms]) => new Promise<void>(ok => { const de = scrollY, t0 = performance.now(); const passo = (t: number) => { const k = Math.min(1, (t - t0) / ms), e = k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2; scrollTo({ top: de + (ate - de) * e, behavior: 'instant' }); if (k < 1) requestAnimationFrame(passo); else ok(); }; requestAnimationFrame(passo); }), [ate, ms]);

const browser = await chromium.launch(), base = { locale: 'pt-BR', timezoneId: 'America/Araguaina', baseURL: BASE } as const;
const cel = { ...base, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, pc = { ...base, viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 };
const fake = await new FakeWhatsapp().start(3198), ia = await new FakeAnthropic().start(3199);
try {
  const ctx = await browser.newContext(pc), a = await ctx.newPage(); await ctx.addInitScript('globalThis.__name = f => f'); await ctx.addInitScript(semLocal); await a.goto('/login');
  await a.getByLabel('E-mail').fill('demo@exemplo.test'); await a.getByLabel('Senha', { exact: true }).fill('demo-senha-123'); await a.getByRole('button', { name: /^Entrar$/ }).click();
  const aceite = a.getByRole('button', { name: 'Aceitar e continuar' }); await aceite.or(a.getByRole('link', { name: 'Pedidos' })).first().waitFor();
  if (await aceite.isVisible()) { await a.getByRole('checkbox').check(); await aceite.click(); await a.waitForURL('**/dashboard**'); }
  const sessao = await ctx.storageState(), mctx = await browser.newContext({ ...cel, storageState: sessao }); await mctx.addInitScript('globalThis.__name = f => f'); await mctx.addInitScript(semLocal); const m = await mctx.newPage();

  // Conta do cliente pronta antes de gravar, para o pedido correr sem cadastro na tela.
  const c = await (await browser.newContext(cel)).newPage(); [a, m, c].forEach(p => p.setDefaultTimeout(10000)); await c.goto(`/conta/criar?voltar=/loja/${LOJA}`);
  await c.getByLabel('Seu nome').fill('Marina (demo)'); await c.getByLabel('E-mail').fill(`marina-${Date.now()}@cliente.test`); await c.getByLabel('WhatsApp (com DDD)').fill('63900000001');
  await c.getByLabel('Senha', { exact: true }).fill('senha-cliente-123'); await c.getByLabel('Confirme a senha').fill('senha-cliente-123');
  await c.getByRole('checkbox', { name: /li e aceito os termos de uso do cliente/ }).check(); await c.getByRole('button', { name: /^Criar conta/ }).click(); await c.waitForURL(u => !u.pathname.endsWith('/criar'));

  await c.goto(`/loja/${LOJA}`); await limpa(c); await espera(600);
  const alvo = await c.getByRole('heading', { name: L.secao }).first().evaluate(e => e.getBoundingClientRect().top + scrollY - 190), dlg = c.getByRole('dialog');
  await gravar(c, 'cliente-pede', 2, async marca => {
    await espera(500); await rolar(c, alvo, 1100); await espera(250);
    marca('produto'); await tocar(c, c.getByRole('button', { name: L.produto }).last(), 700);
    for (const [i, passo] of L.passos.entries()) { marca(['ponto', 'bacon', 'extra'][i]); await tocar(c, dlg.getByText(passo, { exact: true }), i ? 500 : 350); }
    marca('adicionar'); await tocar(c, dlg.getByRole('button', { name: /^Adicionar/ }), 900); await c.getByRole('link', { name: /Ver carrinho/ }).waitFor(); await espera(500);
  });
  await c.getByRole('link', { name: /Ver carrinho/ }).click(); await c.waitForURL(/carrinho|finalizar/); if (!/finalizar/.test(c.url())) await c.goto(`/loja/${LOJA}/finalizar`);
  const bairro = c.getByLabel('Bairro'); await bairro.waitFor(); await bairro.selectOption((await bairro.locator('option', { hasText: L.bairro }).getAttribute('value'))!);
  await c.getByLabel('Rua').fill('Rua Exemplo'); await c.getByLabel('Número').fill('100'); await limpa(c); await c.evaluate(() => scrollTo(0, 0));

  await a.goto('/dashboard/pedidos'); await limpa(a); await espera(800);
  const novo = a.getByText(/Pedido novo!/).first(), enviar = c.getByRole('button', { name: /^Enviar pedido/ });
  // Os dois lados ao mesmo tempo: o cliente envia no celular e o painel do computador recebe sozinho.
  let enviado!: () => void; const foi = new Promise<void>(r => { enviado = r; });
  await Promise.all([
    gravar(c, 'cliente-envia', 2, async marca => { await espera(400); await tocar(c, c.getByText(L.pagar, { exact: true }), 400); const y = await enviar.evaluate(e => e.getBoundingClientRect().bottom + scrollY - innerHeight + 16); await rolar(c, y, 1100); await espera(200); marca('enviar'); await tocar(c, enviar, 0); await c.waitForURL('**/pedido/**?novo=1', { timeout: 20000 }); await c.getByRole('link', { name: 'Enviar pedido no WhatsApp' }).waitFor(); marca('recebido'); enviado(); await espera(2200); }),
    gravar(a, 'painel-recebe', 2, async marca => { await foi; await novo.waitFor({ timeout: 25000 }); marca('novo'); await espera(1500); const card = a.locator('[data-testid^="pedido-"]').first(); marca('confirmar'); await tocar(a, card.getByRole('button', { name: /Confirmar/ }).first(), 1500); await espera(900); }),
  ]);

  await m.goto('/dashboard/cozinha'); await limpa(m); await espera(500);
  await gravar(m, 'cozinha', 2, async marca => { const b = m.getByRole('button', { name: /^(Pronto|Começar|Iniciar|Preparar)/ }).first(); await rolar(m, Math.max(0, await b.evaluate(e => e.getBoundingClientRect().top + scrollY - 480)), 900); await espera(500); marca('pronto'); await tocar(m, b, 1600); });
  for (const [nome, rota, ate] of [['estoque', '/estoque', 620], ['financeiro', '/financeiro', 420], ['relatorios', '/relatorios?periodo=30d', 700], ['clientes', '/clientes', 300], ['entregas', '/entregas', 380]] as const) {
    await m.goto(`/dashboard${rota}`); await limpa(m); await espera(700); await gravar(m, nome, 2, async () => { await espera(400); await rolar(m, ate, 1500); await espera(1400); });
  }
  // Painéis no computador, comanda impressa e monitor da cozinha. A comanda vira imagem para a cena "impressora".
  await a.goto('/dashboard/pedidos'); await limpa(a); await espera(600);
  const ficha = (await a.locator('a[href^="/dashboard/pedidos/"]').evaluateAll(l => l.map(x => x.getAttribute('href')!).find(h => /[0-9a-f-]{36}$/.test(h))))!;
  await a.goto(ficha); await limpa(a); await espera(600);
  const imprimir = a.getByRole('link', { name: /Imprimir pedido/ }).first();
  await gravar(a, 'imprimir', 2, async marca => { await espera(500); await rolar(a, Math.max(0, await imprimir.evaluate(e => e.getBoundingClientRect().top + scrollY - 420)), 700); await espera(300); marca('imprimir'); await tocar(a, imprimir, 200); await a.bringToFront(); await espera(900); });
  const papel = await (await browser.newContext({ ...base, viewport: { width: 420, height: 1200 }, deviceScaleFactor: 3, storageState: sessao })).newPage(); await papel.addInitScript('globalThis.print = () => {}');
  await papel.goto(ficha.replace('/dashboard/pedidos/', '/imprimir/pedido/')); await limpa(papel); await papel.getByTestId('comanda').screenshot({ path: join(OUT, `../telas/${DE ?? 'burger'}-comanda.png`) });
  { const t = join(OUT, '../telas/telas.json'), c = (await papel.getByTestId('comanda').boundingBox())!, d = JSON.parse(readFileSync(t, 'utf8')); d[`${DE ?? 'burger'}-comanda`] = { w: Math.round(c.width), h: Math.round(c.height), dpr: 3, focos: {} }; writeFileSync(t, JSON.stringify(d, null, 1) + '\n'); }
  await a.goto('/dashboard/cozinha'); await limpa(a); await espera(700);
  await gravar(a, 'cozinha-monitor', 2, async marca => {
    await espera(900); marca('comecar'); await tocar(a, a.getByTestId('coluna-a-preparar').getByRole('button', { name: 'Começar preparo' }).last(), 1900);
    marca('pronto'); await tocar(a, a.getByTestId('coluna-em-preparo').getByRole('button', { name: 'Pronto' }).first(), 2000);
  });
  for (const [nome, rota, ate] of [['visao-geral', '', 520], ['financeiro-pc', '/financeiro', 420], ['relatorios-pc', '/relatorios?periodo=30d', 520], ['estoque-pc', '/estoque', 420]] as const) {
    await a.goto(`/dashboard${rota}`); await limpa(a); await espera(900); await gravar(a, nome, 2, async () => { await espera(900); await rolar(a, ate, 1700); await espera(1500); });
  }
  await m.goto('/dashboard'); await limpa(m); await espera(900); await gravar(m, 'visao-cel', 2, async () => { await espera(700); await rolar(m, 700, 1900); await espera(1500); });
  await a.goto('/dashboard'); await limpa(a); await espera(700);
  await gravar(a, 'pc-tour', 2, async marca => {
    await espera(700); for (const n of ['Pedidos', 'Cozinha', 'Estoque', 'Financeiro', 'Relatórios']) { const l = a.getByRole('link', { name: n, exact: true }).first(); if (!await l.isVisible().catch(() => false)) { console.warn('  ! menu', n); continue; } marca(n); await tocar(a, l, 0); await a.waitForLoadState('networkidle').catch(() => {}); await espera(1100); }
  });

  console.log('Robô do WhatsApp (servidor local no lugar da Meta)');
  const phoneId = '770000000001', secret = 'abcdef0123456789abcdef0123456789'; fake.addNumber(phoneId, 'token-demo-abcdefghijklmnop', '+55 63 90000-0000', L.nome);
  await a.goto('/dashboard/whatsapp'); const form = a.getByTestId('form-whatsapp');
  await form.getByLabel('Identificação do número (Phone number ID)').fill(phoneId); await form.getByLabel('Token de acesso permanente').fill('token-demo-abcdefghijklmnop'); await form.getByLabel('Chave secreta do app (App secret)').fill(secret);
  await form.getByRole('button', { name: 'Conectar WhatsApp' }).click(); await a.getByTestId('url-webhook').waitFor();
  const hook = (await a.getByTestId('url-webhook').textContent())!.replace(/^.*?(?=\/api\/)/, ''), verify = (await a.getByTestId('token-verificacao').textContent())!;
  await fetch(`${BASE}${hook}?hub.mode=subscribe&hub.verify_token=${encodeURIComponent(verify)}&hub.challenge=1`);
  const chega = async (msg: { text: string } | { button: string }) => { const i = incoming(phoneId, secret, '5563900000001', msg as never, { name: 'Marina (demo)' }); const r = await fetch(`${BASE}${hook}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': i.signature }, body: i.raw }); if (!r.ok) throw new Error(`webhook ${r.status}`); };
  await chega({ text: 'Oi! Vocês estão abertos?' }); await m.goto('/dashboard/atendimento'); await m.getByRole('link', { name: /Marina/ }).first().click(); await espera(1200); await limpa(m);
  if (quer('robo-responde')) await gravar(m, 'robo-responde', 2, async marca => {
    await espera(700); for (const [n, msg] of [['cardapio', { button: 'cardapio' }], ['horario', { text: 'Qual o endereço de vocês?' }]] as const) { marca(n); await chega(msg); await m.reload(); await limpa(m); await rolar(m, 99999, 700); await espera(1400); }
  });

  // Conversa com a IA: o caminho é o do sistema (webhook, banco, tela). O texto da resposta é roteirizado aqui, com os dados da loja fictícia: no vídeo, avisar que é simulação.
  if (quer('ia-responde') && X?.conversa) {
    const manda = async (text: string) => { const i = incoming(phoneId, secret, '5563900000002', { text } as never, { name: 'Rafael (demo)' }); await fetch(`${BASE}${hook}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': i.signature }, body: i.raw }); };
    const atualiza = async () => { await m.evaluate('window.next.router.refresh()'); await espera(900); await rolar(m, await m.evaluate(() => document.documentElement.scrollHeight - innerHeight), 500); }, [abre, ...resto] = X.conversa;
    ia.queue.push(...X.conversa.map(x => ({ resposta: x.ia, acao: x.acao }))); await manda(abre.cliente); await espera(2500);
    await m.goto('/dashboard/atendimento'); await m.getByRole('link', { name: /Rafael/ }).first().click(); await espera(1200); await limpa(m); await m.evaluate(() => scrollTo(0, 99999));
    await gravar(m, 'ia-responde', 2, async marca => { await espera(1500); for (const [n, x] of resto.entries()) { marca(`pergunta${n + 1}`); await manda(x.cliente); await espera(150); await atualiza(); await espera(1300); marca(`resposta${n + 1}`); await atualiza(); await espera(2300); } });
  }
} finally { writeFileSync(`${OUT}/gravacoes.json`, JSON.stringify(mapa, null, 1) + '\n'); await browser.close(); await fake.stop(); await ia.stop(); }
