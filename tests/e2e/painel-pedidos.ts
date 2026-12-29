/**
 * Etapa 4 no navegador: o cliente faz o pedido pela vitrine e a loja recebe no painel com aviso
 * (faixa, som e título da aba), leva o pedido até concluído, avisa o cliente pelo WhatsApp,
 * imprime, cancela com motivo e vê o alerta de pedido parado. Outra loja não abre o pedido.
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
const shot = async (p: Page, n: string) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/painel-${String(++step).padStart(2, '0')}-${n}.png`, fullPage: true }); };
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
async function customerOrder(c: Page, slug: string) {
  await c.goto(`${BASE}/loja/${slug}`);
  await c.getByRole('button', { name: /^X-Burguer/ }).click();
  await c.getByRole('dialog').getByRole('button', { name: /^Adicionar/ }).click();
  await c.getByRole('link', { name: /Ver carrinho/ }).click();
  await entrarParaPedir(c);
  await c.getByLabel('Seu nome').fill('Maria Cliente');
  await c.getByLabel('Seu WhatsApp (com DDD)').fill('(11) 98888-7777');
  const bairro = c.getByLabel('Bairro');
  await bairro.selectOption((await bairro.locator('option', { hasText: 'Centro' }).getAttribute('value'))!);
  await c.getByLabel('Rua').fill('Rua das Flores');
  await c.getByLabel('Número').fill('123');
  await c.getByText('Dinheiro', { exact: true }).click();
  await c.getByText('Vou precisar de troco').click();
  await c.getByLabel('Troco para quanto?').fill('50');
  await c.getByRole('button', { name: /^Enviar pedido/ }).click();
  await c.waitForURL('**/pedido/**?novo=1', { timeout: 20000 });
  return c.url().replace('?novo=1', '');
}

await sql`DELETE FROM rate_limits`;
const browser = await chromium.launch();
try {
  const { page: a, store } = await signupWithStore(browser, 'painel-a');
  await seedMenu(store);
  const c = await (await browser.newContext(phone)).newPage();

  console.log('Loja abre o painel de pedidos e liga o som');
  await a.goto(`${BASE}/dashboard/pedidos`);
  ok(await seen(a.getByText('Nenhum pedido em andamento.')), 'painel vazio antes do primeiro pedido');
  await a.getByRole('button', { name: 'Ligar som' }).click();
  ok(await seen(a.getByRole('button', { name: /Som ligado/ })), 'som ligado com um toque');

  console.log('Cliente pede e a loja é avisada sozinha');
  const track1 = await customerOrder(c, store.slug);
  ok(await seen(a.getByRole('alert').getByText('Pedido novo! #1'), 25000), 'faixa "Pedido novo! #1" aparece sem recarregar a página');
  ok(Number(await a.getByTestId('avisos-pedidos').getAttribute('data-toques')) >= 1, 'som de pedido novo tocou');
  ok((await a.title()).startsWith('(1) '), 'título da aba mostra 1 pedido novo');
  ok(await seen(a.getByTestId('pedido-1').getByText('Maria Cliente')), 'pedido aparece na lista');
  ok(await a.evaluate(() => document.documentElement.scrollWidth) <= 390, 'painel de pedidos cabe no celular');
  const stages = a.getByRole('navigation', { name: 'Etapas do pedido' });
  ok(await seen(stages.getByRole('button', { name: /Novos/, pressed: true })), 'celular abre na fila de novos');
  ok(await seen(a.getByTestId('pedido-1').getByText('1× X-Burguer')), 'item visível sem abrir o detalhe');
  await shot(a, 'lista-pedido-novo');

  console.log('Loja leva o pedido adiante');
  await a.getByTestId('pedido-1').getByRole('button', { name: 'Confirmar pedido' }).click();
  ok(await seen(a.getByTestId('pedido-1').getByRole('button', { name: 'Começar preparo' })), 'confirmado com um toque; próximo passo: começar preparo');
  ok(await seen(stages.getByRole('button', { name: /Em preparo/, pressed: true })), 'acompanha a confirmação no celular');
  await a.getByTestId('pedido-1').getByRole('link').first().click();
  await a.waitForURL('**/dashboard/pedidos/*');
  ok(await seen(a.getByTestId('status-pedido').getByText('Confirmado')), 'detalhe mostra "Confirmado"');
  ok(await seen(a.getByText('Levar troco de R$ 25,00 (cliente paga com R$ 50,00)')), 'troco calculado: 50,00 − 25,00');
  ok(await seen(a.getByText('Rua das Flores, 123')), 'endereço de entrega');
  // Aviso sem a Meta: com a opção ligada neste aparelho, mudar a etapa abre o WhatsApp com a mensagem pronta.
  await a.context().route('https://wa.me/**', r => r.fulfill({ body: 'WhatsApp (simulado)' }));
  await a.evaluate(() => localStorage.setItem('whatsapp-ao-mudar', '1'));
  const [wa] = await Promise.all([a.context().waitForEvent('page'), a.getByRole('button', { name: 'Começar preparo' }).click()]);
  const waText = new URL(wa.url()).searchParams.get('text') ?? '';
  ok(wa.url().startsWith('https://wa.me/5511988887777') && waText.includes('está sendo preparado'), 'ao mudar a etapa, abre o WhatsApp com o aviso pronto (sem a Meta)');
  await wa.close();
  await a.evaluate(() => localStorage.removeItem('whatsapp-ao-mudar'));
  ok(await seen(a.getByTestId('status-pedido').getByText('Em preparo')), 'em preparo');
  const notify = await a.getByRole('link', { name: /^Avisar cliente/ }).getAttribute('href');
  const msg = decodeURIComponent(notify!.split('?text=')[1] ?? '');
  ok(notify!.startsWith('https://wa.me/5511988887777?text=') && msg.includes('Maria, seu pedido #1 está sendo preparado') && msg.includes('/pedido/'), 'aviso ao cliente no WhatsApp com a situação e o link');
  ok(await seen(a.getByTestId('historico').getByText('por Pessoa painel-a')), 'histórico mostra quem mudou');
  await shot(a, 'detalhe');

  await c.goto(track1);
  ok(await seen(c.locator('[aria-current="step"]').getByText('Em preparo')), 'cliente vê "Em preparo" no acompanhamento');

  await a.getByRole('button', { name: 'Saiu para entrega' }).click();
  ok(await seen(a.getByRole('button', { name: 'Concluir' })), 'saiu para entrega');
  await a.getByRole('button', { name: 'Concluir' }).click();
  ok(await seen(a.getByText('Pedido concluído.')), 'pedido concluído');

  console.log('Impressão');
  const orderId = a.url().split('/').pop()!;
  const p = await a.context().newPage();
  // A janela de impressão não abre no navegador de teste: só registramos que foi pedida.
  await p.addInitScript(() => { window.print = () => { document.body.dataset.impresso = '1'; }; });
  await p.goto(`${BASE}/imprimir/pedido/${orderId}`);
  const comanda = p.getByTestId('comanda');
  ok(await seen(comanda.getByText('PEDIDO #1')) && await seen(comanda.getByText('Troco p/ R$ 50,00: levar R$ 25,00')) && await seen(comanda.getByText('Rua das Flores, 123')), 'comanda com número, troco e endereço');
  await p.waitForFunction(() => document.body.dataset.impresso === '1');
  ok(true, 'janela de impressão abre sozinha');
  await p.getByRole('link', { name: 'Usar papel de 58 mm' }).click();
  await p.waitForURL('**largura=58');
  ok(Math.round((await comanda.boundingBox())!.width) <= 210, 'opção de papel 58 mm');
  await shot(p, 'comanda');
  await p.close();

  console.log('Resumo do dia');
  await a.goto(`${BASE}/dashboard/pedidos?ver=finalizados`);
  ok(await seen(a.getByTestId('pedido-1').getByText('Concluído')), 'finalizados de hoje mostram o #1');
  ok(await seen(a.getByText('Pedidos hoje').locator('..').getByText('1', { exact: true })), 'resumo: 1 pedido hoje');
  ok(await seen(a.getByTestId('mais-vendidos').getByText('X-Burguer')), 'mais vendidos de hoje');

  console.log('Pedido parado e cancelamento');
  const track2 = await customerOrder(c, store.slug);
  await platform(tx => tx`UPDATE orders SET created_at = now() - interval '11 minutes' WHERE store_id = ${store.id} AND number = 2`);
  await a.goto(`${BASE}/dashboard`);
  ok(await seen(a.getByTestId('pedido-parado').getByText('1 pedido está esperando confirmação há mais de 10 minutos.'), 20000), 'alerta de pedido parado no painel');
  ok(await seen(a.getByTestId('vendas-hoje')), 'visão geral mostra as vendas de hoje');
  const queues = a.getByRole('region', { name: 'Agora', exact: true });
  ok(await seen(queues.getByRole('link', { name: /Aguardando aceite 1/ })), 'fila mostra o pedido pendente');
  await shot(a, 'pedido-parado');
  ok(await seen(a.getByTestId('ultimos-pedidos').getByText('#2')) && await seen(a.getByTestId('ultimos-pedidos').getByText('#1')), 'visão geral lista os últimos pedidos');
  const vendido = (await a.getByTestId('vendas-hoje').locator('dd').first().innerText()).trim();
  ok(await a.getByTestId('qr-cardapio').count() === 0, 'QR Code não é gerado ao abrir o painel');
  await a.getByRole('button', { name: 'Mostrar QR Code' }).click();
  ok(await seen(a.getByTestId('qr-cardapio').locator('svg')), 'QR Code aparece quando a pessoa pede');
  await a.getByRole('navigation', { name: 'Período' }).getByRole('link', { name: '7 dias' }).click();
  await a.waitForURL('**/dashboard?periodo=7d');
  ok(await seen(a.getByText('Vendas por dia · 7 dias')), 'filtro de período troca o gráfico');
  await a.goto(`${BASE}/dashboard/relatorios?periodo=hoje`);
  ok(await seen(a.getByText(vendido, { exact: true })), `relatório de hoje bate com a visão geral (${vendido})`);
  await a.goto(`${BASE}/dashboard/pedidos`);
  await a.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [320, 768, 1440]) {
    await a.setViewportSize({ width, height: 900 });
    ok(await a.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `quadro cabe em ${width}px`);
    if (width === 1440) {
      ok(await a.getByTestId('lista-pedidos').locator('section:visible').count() === 4, 'quatro etapas visíveis no computador');
      await shot(a, 'quadro-desktop');
    }
  }
  ok(await a.getByTestId('lista-pedidos').evaluate(el => el.getAnimations({ subtree: true }).length === 0), 'quadro sem animações com movimento reduzido');
  await a.setViewportSize({ width: 390, height: 844 });
  await a.getByTestId('pedido-2').getByRole('link').first().click();
  await a.waitForURL('**/dashboard/pedidos/*');
  const detail2 = a.url();
  // segunda tela aberta no mesmo pedido (outra pessoa da equipe)
  const b2 = await a.context().newPage();
  await b2.goto(detail2);
  await a.getByText('Cancelar pedido…').click();
  await a.getByLabel('Motivo do cancelamento (o cliente vai ver)').fill('Acabou o pão');
  await a.getByRole('button', { name: 'Confirmar cancelamento' }).click();
  ok(await seen(a.getByText('Cancelado. Motivo: Acabou o pão')), 'cancelado com motivo');
  await b2.getByRole('button', { name: 'Confirmar pedido' }).click();
  ok(await seen(b2.getByText('Este pedido mudou enquanto você olhava.')), 'tela desatualizada não confirma pedido já cancelado');
  ok(await seen(b2.getByTestId('status-pedido').getByText('Cancelado')), 'e a tela se atualiza sozinha');
  await b2.close();
  await c.goto(track2);
  ok(await seen(c.getByText('Pedido cancelado. Motivo: Acabou o pão')), 'cliente vê o cancelamento e o motivo');

  console.log('Outra loja não abre o pedido');
  const { page: other } = await signupWithStore(browser, 'painel-b');
  const r1 = await other.goto(`${BASE}/dashboard/pedidos/${orderId}`);
  ok(r1?.status() === 404, 'detalhe do pedido de outra loja dá 404');
  const r2 = await other.goto(`${BASE}/imprimir/pedido/${orderId}`);
  ok(r2?.status() === 404, 'impressão do pedido de outra loja dá 404');
  await other.goto(`${BASE}/dashboard/pedidos?ver=finalizados`);
  ok(await seen(other.getByText('Nenhum pedido finalizado hoje.')), 'lista da outra loja não mostra os pedidos');
  console.log('\nPainel de pedidos: todos os passos passaram.');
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
