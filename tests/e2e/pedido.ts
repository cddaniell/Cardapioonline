/**
 * Etapa 3 no navegador, em tela de celular: o cliente monta o carrinho (adicional obrigatório,
 * pizza meio a meio), cria a conta de cliente com aceite dos termos, o servidor recusa preço desatualizado, o pedido é gravado
 * uma vez só (mesmo com toque duplo), e o cliente vai para o acompanhamento com o WhatsApp pronto.
 */
import { chromium, devices, type Page } from 'playwright';
import postgres from 'postgres';

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:3100';
const SHOTS = process.env.E2E_SCREENSHOTS;
const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
const platform = <T,>(fn: (tx: postgres.TransactionSql) => Promise<T>) => sql.begin(async tx => { await tx`SELECT set_config('app.scope', 'platform', true)`; return fn(tx); }) as Promise<T>;
const run = Date.now().toString(36);
function ok(c: unknown, m: string): asserts c { if (!c) throw new Error('FALHOU: ' + m); console.log('  ✓ ' + m); }
let step = 0;
const shot = async (p: Page, n: string) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/pedido-${String(++step).padStart(2, '0')}-${n}.png`, fullPage: true }); };
const seen = (l: ReturnType<Page['getByText']>, timeout = 10000) => l.first().waitFor({ timeout }).then(() => true, () => false);

/** Loja publicada com cardápio, bairro e pagamento, direto no banco (as telas da loja são cobertas por outros testes). */
async function seedStore(label: string) {
  return platform(async tx => {
    const [u] = await tx`INSERT INTO users (full_name, email, password_hash, terms_accepted_at, terms_version) VALUES (${`Dono ${label}`}, ${`${label}-${run}@exemplo.test`}, 'x', now(), '1') RETURNING id`;
    const [t] = await tx`INSERT INTO tenants (name, created_by) VALUES (${`Loja ${label}`}, ${u.id}) RETURNING id`;
    const slug = `${label}-${run}`;
    const [s] = await tx`INSERT INTO stores (tenant_id, slug, name, segment, whatsapp, is_published) VALUES (${t.id}, ${slug}, ${`Pizzaria ${label}`}, 'Pizzaria', '11977776666', true) RETURNING id`;
    const T = t.id, S = s.id;
    await tx`INSERT INTO delivery_areas (tenant_id, store_id, name, fee_cents, min_order_cents, eta_minutes) VALUES (${T}, ${S}, 'Centro', 500, 2000, 40)`;
    const [lanches] = await tx`INSERT INTO menu_categories (tenant_id, store_id, name, position) VALUES (${T}, ${S}, 'Lanches', 1) RETURNING id`;
    const [pizzas] = await tx`INSERT INTO menu_categories (tenant_id, store_id, name, kind, pizza_max_flavors, position) VALUES (${T}, ${S}, 'Pizzas', 'pizza', 2, 2) RETURNING id`;
    const [ponto] = await tx`INSERT INTO option_groups (tenant_id, store_id, name, min_choices, max_choices) VALUES (${T}, ${S}, 'Ponto da carne', 1, 1) RETURNING id`;
    const [extras] = await tx`INSERT INTO option_groups (tenant_id, store_id, name, min_choices, max_choices) VALUES (${T}, ${S}, 'Extras', 0, 2) RETURNING id`;
    await tx`INSERT INTO option_items (tenant_id, store_id, group_id, name, price_cents, position) VALUES
      (${T}, ${S}, ${ponto.id}, 'Ao ponto', 0, 1), (${T}, ${S}, ${ponto.id}, 'Bem passado', 0, 2),
      (${T}, ${S}, ${extras.id}, 'Bacon', 400, 1), (${T}, ${S}, ${extras.id}, 'Ovo', 200, 2)`;
    const [xb] = await tx`INSERT INTO products (tenant_id, store_id, category_id, name, price_cents, position) VALUES (${T}, ${S}, ${lanches.id}, 'X-Burguer', 2590, 1) RETURNING id`;
    await tx`INSERT INTO product_option_groups (tenant_id, store_id, product_id, group_id, position) VALUES (${T}, ${S}, ${xb.id}, ${ponto.id}, 1), (${T}, ${S}, ${xb.id}, ${extras.id}, 2)`;
    for (const [name, m, g, pos] of [['Calabresa', 4500, 5500, 1], ['Portuguesa', 4800, 5800, 2]] as const) {
      const [p] = await tx`INSERT INTO products (tenant_id, store_id, category_id, name, price_cents, position) VALUES (${T}, ${S}, ${pizzas.id}, ${name}, 0, ${pos}) RETURNING id`;
      await tx`INSERT INTO product_sizes (tenant_id, store_id, product_id, name, price_cents, position) VALUES (${T}, ${S}, ${p.id}, 'Média', ${m}, 1), (${T}, ${S}, ${p.id}, 'Grande', ${g}, 2)`;
    }
    return { id: S as string, tenantId: T as string, slug, xb: xb.id as string };
  });
}

await sql`DELETE FROM rate_limits`;
const browser = await chromium.launch();
try {
  const phone = { ...devices['iPhone 13'], locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' };
  const store = await seedStore('pedido-a');
  const c = await (await browser.newContext(phone)).newPage();

  console.log('Cliente monta o carrinho');
  await c.goto(`${BASE}/loja/${store.slug}`);
  ok(await seen(c.getByTestId('tecnologia-nextmenu')), 'assinatura discreta Tecnologia NextMenu no cardápio');
  await c.getByRole('button', { name: /^X-Burguer/ }).click();
  const dlg = c.getByRole('dialog');
  await dlg.getByRole('button', { name: /^Adicionar/ }).click();
  ok(await seen(dlg.getByText('X-Burguer: escolha ponto da carne.')), 'adicional obrigatório é cobrado antes de adicionar');
  await dlg.getByText('Bem passado').click();
  await dlg.getByText('Bacon').click();
  await dlg.getByRole('button', { name: 'Aumentar quantidade' }).click();
  await dlg.getByPlaceholder('Ex.: sem cebola').fill('sem cebola');
  ok(await seen(dlg.getByRole('button', { name: /Adicionar · R\$\s59,80/ })), 'preço ao vivo: 2 × (25,90 + 4,00) = 59,80');
  await shot(c, 'produto-escolhas');
  await dlg.getByRole('button', { name: /^Adicionar/ }).click();
  ok(await seen(c.getByText('X-Burguer foi para o carrinho.')), 'aviso de item adicionado');

  await c.getByRole('button', { name: /^Calabresa/ }).click();
  await dlg.getByText('Grande').first().click();
  await dlg.getByText('Portuguesa').click();
  ok(await seen(dlg.getByRole('button', { name: /Adicionar · R\$\s58,00/ })), 'pizza meio a meio cobra o sabor mais caro (58,00)');
  await dlg.getByRole('button', { name: /^Adicionar/ }).click();
  ok(await seen(c.getByRole('link', { name: /Ver carrinho \(3\)/ })), 'barra do carrinho com 3 itens');
  ok(await c.evaluate(() => document.documentElement.scrollWidth) <= 390, 'vitrine com carrinho cabe no celular');

  console.log('Finalizar com conta de cliente');
  await c.getByRole('link', { name: /Ver carrinho/ }).click();
  await entrarParaPedir(c);
  ok(await seen(c.getByText('Calabresa / Portuguesa (Grande)')), 'carrinho mostra a pizza com os dois sabores');
  await c.getByLabel('Seu nome').fill('Maria Cliente');
  await c.getByLabel('Seu WhatsApp (com DDD)').fill('(11) 98888-7777');
  const bairro = c.getByLabel('Bairro');
  await bairro.selectOption((await bairro.locator('option', { hasText: 'Centro' }).getAttribute('value'))!);
  await c.getByLabel('Rua').fill('Rua das Flores');
  await c.getByLabel('Número').fill('123');
  await c.getByText('Dinheiro', { exact: true }).click();
  await c.getByText('Vou precisar de troco').click();
  await c.getByLabel('Troco para quanto?').fill('150');
  ok(await seen(c.getByTestId('total').getByText(/R\$\s122,80/)), 'total na tela: 59,80 + 58,00 + 5,00 de entrega = 122,80');
  await shot(c, 'finalizar');

  console.log('Preço mudou depois de montar o carrinho');
  await platform(tx => tx`UPDATE products SET price_cents = 2790 WHERE id = ${store.xb}`);
  await c.getByRole('button', { name: /^Enviar pedido/ }).click();
  ok(await seen(c.getByText('Os preços ou itens do cardápio mudaram. Confira o carrinho antes de enviar.')), 'servidor recusa total desatualizado');
  ok(await seen(c.getByTestId('total').getByText(/R\$\s126,80/)), 'tela recarrega com o preço novo (126,80)');
  const [{ n: none }] = await platform(tx => tx`SELECT count(*)::int AS n FROM orders WHERE store_id = ${store.id}`);
  ok(none === 0, 'nada gravado com preço desatualizado');

  console.log('Envio (toque duplo não duplica)');
  const send = c.getByRole('button', { name: /^Enviar pedido/ });
  await send.dblclick();
  await c.waitForURL('**/pedido/**?novo=1', { timeout: 20000 });
  const trackUrl = c.url().split('?')[0];
  ok(await seen(c.getByRole('heading', { name: 'Pedido #1 recebido!' })), 'pedido #1 recebido');
  const [{ n: count }] = await platform(tx => tx`SELECT count(*)::int AS n FROM orders WHERE store_id = ${store.id}`);
  ok(count === 1, 'toque duplo gravou um pedido só');
  const [o] = await platform(tx => tx`SELECT total_cents, subtotal_cents, delivery_fee_cents, change_for_cents, customer_phone, status FROM orders WHERE store_id = ${store.id}`);
  ok(o.total_cents === 12680 && o.delivery_fee_cents === 500 && o.change_for_cents === 15000 && o.customer_phone === '11988887777' && o.status === 'novo', 'pedido gravado com valores do servidor');
  const wa = await c.getByRole('link', { name: 'Enviar pedido no WhatsApp' }).getAttribute('href');
  const text = decodeURIComponent(wa!.split('?text=')[1] ?? '').replace(/ /g, ' ');
  ok(wa!.startsWith('https://wa.me/5511977776666?text='), 'WhatsApp da loja');
  ok(text.includes('*Pedido #1*') && text.includes('2x X-Burguer – R$ 63,80') && text.includes('+ Bacon') && text.includes('1x Calabresa / Portuguesa (Grande) – R$ 58,00') && text.includes('*Total: R$ 126,80*') && text.includes('troco para R$ 150,00') && text.includes('Rua das Flores, 123') && text.includes('/pedido/'), 'mensagem do pedido completa');
  ok(await seen(c.getByTestId('situacao-pedido').getByText('Recebido')), 'acompanhamento mostra "Recebido"');
  ok(await c.evaluate(() => document.documentElement.scrollWidth) <= 390, 'acompanhamento cabe no celular');
  await shot(c, 'acompanhar');

  console.log('Carrinho limpo e link protegido');
  await c.goto(`${BASE}/loja/${store.slug}/finalizar`);
  ok(await seen(c.getByText('Seu carrinho está vazio')), 'carrinho esvaziado depois do envio');
  const [{ id: orderId }] = await platform(tx => tx`SELECT id FROM orders WHERE store_id = ${store.id}`);
  const forged = await c.goto(`${BASE}/pedido/${orderId}.${'A'.repeat(32)}`);
  ok(forged?.status() === 404, 'link de acompanhamento com assinatura falsa não abre');

  console.log('Peça de novo');
  await c.goto(`${BASE}/loja/${store.slug}`);
  const again = c.getByTestId('peca-de-novo');
  ok(await seen(again), 'cardápio mostra "Peça de novo" depois do pedido');
  const againText = (await again.textContent()) ?? '';
  ok(againText.includes('2× X-Burguer') && againText.includes('Calabresa') && againText.replace(/\u00a0/g, ' ').includes('R$ 121,80'), 'último pedido com itens e preço de hoje (sem a taxa)');
  await again.getByRole('button', { name: /^Colocar no carrinho/ }).click();
  const lines = await c.evaluate(slug => JSON.parse(localStorage.getItem(`carrinho:${slug}`) ?? '[]').length, store.slug);
  ok(lines === 2, 'itens do último pedido foram para o carrinho');
  ok(!(await again.count()), '"Peça de novo" some com o carrinho cheio');
  ok(!(await c.evaluate(slug => localStorage.getItem(`ultimo-pedido:${slug}`) ?? '', store.slug)).match(/11988887777|Flores/), 'último pedido guardado sem telefone nem endereço');
  await c.evaluate(slug => localStorage.removeItem(`carrinho:${slug}`), store.slug);
  console.log('Cardápio escuro por padrão, claro pelo botão');
  await c.evaluate(() => { localStorage.setItem('tema', 'claro'); localStorage.removeItem('tema-cliente'); });
  await c.goto(`${BASE}/loja/${store.slug}`);
  ok(await c.evaluate(() => document.documentElement.classList.contains('dark')), 'cardápio abre escuro mesmo com o painel no claro');
  await c.getByRole('button', { name: /^X-Burguer/ }).click();
  const darkBg = await c.getByRole('dialog').evaluate(d => getComputedStyle(d).backgroundColor);
  ok(darkBg !== 'rgb(255, 255, 255)', `ficha do produto com fundo escuro (${darkBg})`);
  await c.keyboard.press('Escape');
  await c.getByTestId('tema-cliente').click();
  ok(!(await c.evaluate(() => document.documentElement.classList.contains('dark'))), 'botão de sol/lua troca para o claro');
  await c.reload();
  ok(!(await c.evaluate(() => document.documentElement.classList.contains('dark'))), 'escolha do claro fica salva no aparelho');
  await c.getByRole('button', { name: /^X-Burguer/ }).click();
  const sheetBg = await c.getByRole('dialog').evaluate(d => getComputedStyle(d).backgroundColor);
  ok(sheetBg === 'rgb(255, 255, 255)', `no claro a ficha tem fundo branco (${sheetBg})`);
  await c.keyboard.press('Escape');
  await c.evaluate(() => localStorage.removeItem('tema-cliente'));

  console.log('Avaliação depois de concluído');
  await c.goto(trackUrl);
  ok(!(await c.getByTestId('avaliar-pedido').count()), 'pedido em andamento ainda não pede avaliação');
  await platform(tx => tx`UPDATE orders SET status = 'concluido' WHERE store_id = ${store.id}`);
  await c.goto(trackUrl);
  const form = c.getByTestId('avaliar-pedido');
  ok(await seen(form), 'pedido concluído pede avaliação');
  ok(await form.getByRole('button', { name: 'Enviar avaliação' }).isDisabled(), 'enviar só depois de escolher as estrelas');
  await form.getByRole('radio', { name: /^4 estrelas/ }).click();
  await form.getByRole('textbox').fill('Chegou rápido e quentinho');
  await form.getByRole('button', { name: 'Enviar avaliação' }).click();
  ok(await seen(c.getByTestId('avaliacao-enviada').or(c.getByTestId('avaliacao-feita'))), 'cliente vê o agradecimento');
  const [rv] = await platform(tx => tx`SELECT r.rating, r.comment FROM order_reviews r JOIN orders o ON o.id = r.order_id WHERE o.store_id = ${store.id}`);
  ok(rv?.rating === 4 && rv.comment === 'Chegou rápido e quentinho', 'avaliação gravada');
  await c.goto(trackUrl);
  ok(await seen(c.getByTestId('avaliacao-feita')), 'depois de avaliar mostra a nota em vez do formulário');
  await shot(c, 'avaliacao');
  await platform(tx => tx`UPDATE orders SET status = 'novo' WHERE store_id = ${store.id}`);

  console.log('Loja pausada não recebe pedido');
  await platform(tx => tx`UPDATE stores SET orders_paused = true WHERE id = ${store.id}`);
  await c.goto(`${BASE}/loja/${store.slug}`);
  await c.getByRole('button', { name: /^X-Burguer/ }).click();
  ok(await seen(c.getByRole('dialog').getByText('A loja pausou os pedidos agora.')), 'produto avisa que a loja pausou');
  ok(!(await c.getByRole('dialog').getByRole('button', { name: /^Adicionar/ }).count()), 'sem botão de adicionar com a loja pausada');
  console.log('\nPedido: todos os passos passaram.');
} finally {
  await browser.close();
  await sql.end();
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
