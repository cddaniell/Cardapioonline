/**
 * Etapa 1 no navegador, em tela de celular: um lojista cadastra o cardápio com fotos e adicionais,
 * e outra loja não vê nem altera nada. Roda contra o app em E2E_BASE_URL (ver fluxo-principal.ts).
 */
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, devices, type Page } from 'playwright';
import postgres from 'postgres';

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:3100';
const SHOTS = process.env.E2E_SCREENSHOTS;
const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
const platform = <T,>(fn: (tx: postgres.TransactionSql) => Promise<T>) => sql.begin(async tx => { await tx`SELECT set_config('app.scope', 'platform', true)`; return fn(tx); }) as Promise<T>;
const run = Date.now().toString(36);
function ok(c: unknown, m: string): asserts c { if (!c) throw new Error('FALHOU: ' + m); console.log('  ✓ ' + m); }
let step = 0;
const shot = async (p: Page, n: string) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/cardapio-${String(++step).padStart(2, '0')}-${n}.png`, fullPage: true }); };

const IMG = join(import.meta.dirname, '../../public/img/ilustracoes');
const photos = ['hamburguer', 'pizza', 'bebida', 'sobremesa', 'acai', 'marmita'].map(n => join(IMG, `${n}.webp`));
const tmp = mkdtempSync(join(tmpdir(), 'e2e-'));
const fakeJpg = join(tmp, 'falsa.jpg');
writeFileSync(fakeJpg, 'isto não é uma imagem');
const pngPath = join(import.meta.dirname, '../../public/img/icone-192.png');

async function signupWithStore(page: Page, label: string) {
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
}

async function newCategory(page: Page, name: string, pizza = false) {
  await page.getByRole('button', { name: /Nova categoria|Criar primeira categoria/ }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Nome da categoria').fill(name);
  if (pizza) await dlg.getByText('Pizza (sabores)').click();
  await dlg.getByRole('button', { name: 'Criar categoria' }).click();
  await dlg.waitFor({ state: 'detached' });
  await page.getByRole('heading', { name, exact: true }).waitFor();
}

async function newGroup(page: Page, name: string, min: number, max: number, items: [string, string][]) {
  await page.goto(`${BASE}/dashboard/cardapio/adicionais/novo`);
  await page.getByLabel('Nome do grupo').fill(name);
  await page.getByLabel('Mínimo de escolhas').fill(String(min));
  await page.getByLabel('Máximo de escolhas').fill(String(max));
  for (const [i, [n, p]] of items.entries()) {
    if (i > 0) await page.getByRole('button', { name: 'Adicionar opção' }).click();
    await page.getByLabel(`Nome ${i + 1}`).fill(n);
    await page.getByLabel(`Preço ${i + 1}`).fill(p);
  }
  await page.getByRole('button', { name: 'Criar grupo' }).click();
  await page.waitForURL('**/adicionais?salvo=1');
}

interface P { name: string; category: string; price?: string; sizes?: [string, string][]; photo?: string; groups?: string[] }
async function newProduct(page: Page, p: P) {
  await page.goto(`${BASE}/dashboard/cardapio/produto/novo`);
  if (p.photo) await page.locator('input[name=photo]').setInputFiles(p.photo);
  await page.getByLabel('Nome', { exact: true }).fill(p.name);
  await page.getByLabel('Descrição').fill(`Delicioso ${p.name.toLowerCase()}.`);
  const sel = page.getByLabel('Categoria');
  await sel.selectOption((await sel.locator('option').filter({ hasText: new RegExp(`^${p.category}( \\(pizza\\))?$`) }).getAttribute('value'))!);
  if (p.sizes) {
    const box = page.getByLabel(/Tem tamanhos/);
    if (await box.count()) await box.check();
    for (const [i, [n, v]] of p.sizes.entries()) {
      if (i > 0) await page.getByRole('button', { name: 'Adicionar tamanho' }).click();
      await page.getByLabel(`Nome ${i + 1}`).fill(n);
      await page.getByLabel(`Preço ${i + 1}`).fill(v);
    }
  } else await page.getByLabel('Preço de venda').fill(p.price!);
  for (const g of p.groups ?? []) await page.getByText(g, { exact: true }).click();
  await page.getByRole('button', { name: 'Criar produto' }).click();
  await page.waitForURL('**/dashboard/cardapio?salvo=*', { timeout: 20000 });
}

await sql`DELETE FROM rate_limits`;
const browser = await chromium.launch();
try {
  const phone = { ...devices['iPhone 13'], locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' };
  const ctxA = await browser.newContext(phone);
  const a = await ctxA.newPage();
  console.log('Loja A cadastra o cardápio pelo celular');
  await signupWithStore(a, 'cardapio-a');
  await a.goto(`${BASE}/dashboard/cardapio`);
  ok(await a.getByText('Refrigerante lata 350 ml', { exact: true }).isVisible(), 'loja nova já vem com o cardápio inicial');
  ok(await a.getByTestId('dicas-cardapio').getByText(/sem foto/).isVisible(), 'painel dá dicas para melhorar o cardápio');
  // Este teste monta o cardápio do zero: apaga o inicial e confere a orientação do cardápio vazio.
  await platform(async tx => {
    const [s] = await tx`SELECT id FROM stores WHERE name = ${`Lanchonete cardapio-a ${run}`}`;
    await tx`DELETE FROM products WHERE store_id = ${s.id}`; await tx`DELETE FROM menu_categories WHERE store_id = ${s.id}`;
  });
  await a.reload();
  ok(await a.getByText('Comece criando uma categoria').isVisible(), 'cardápio vazio orienta o primeiro passo');
  await newCategory(a, 'Lanches');
  await newCategory(a, 'Pizzas', true);
  await newCategory(a, 'Bebidas');
  await newCategory(a, 'Sobremesas');
  ok(true, '4 categorias criadas (uma de pizza)');

  await newGroup(a, 'Escolha o ponto', 1, 1, [['Mal passado', '0'], ['Ao ponto', '0'], ['Bem passado', '0']]);
  await newGroup(a, 'Extras', 0, 5, [['Bacon', '4,00'], ['Cheddar', '3,50'], ['Ovo', '2,00']]);
  await newGroup(a, 'Borda', 0, 1, [['Catupiry', '8,00'], ['Cheddar', '8,00']]);
  ok(true, '3 grupos de adicionais criados');

  const products: P[] = [
    { name: 'X-Burguer', category: 'Lanches', price: '25,90', photo: photos[0], groups: ['Escolha o ponto', 'Extras'] },
    { name: 'X-Bacon', category: 'Lanches', price: '29,90', photo: photos[0], groups: ['Escolha o ponto', 'Extras'] },
    { name: 'Marmita do dia', category: 'Lanches', sizes: [['Pequena', '18,00'], ['Grande', '24,00']], photo: photos[5] },
    { name: 'Calabresa', category: 'Pizzas', sizes: [['Média', '45,00'], ['Grande', '55,00']], photo: photos[1], groups: ['Borda'] },
    { name: 'Mussarela', category: 'Pizzas', sizes: [['Média', '42,00'], ['Grande', '52,00']], photo: photos[1], groups: ['Borda'] },
    { name: 'Portuguesa', category: 'Pizzas', sizes: [['Média', '48,00'], ['Grande', '58,00']], photo: photos[1], groups: ['Borda'] },
    { name: 'Refrigerante lata', category: 'Bebidas', price: '6,00', photo: photos[2] },
    { name: 'Suco de laranja', category: 'Bebidas', price: '9,00', photo: pngPath },
    { name: 'Pudim', category: 'Sobremesas', price: '12,00', photo: photos[3] },
    { name: 'Açaí 500 ml', category: 'Sobremesas', price: '22,00', photo: photos[4] },
  ];
  for (const p of products) await newProduct(a, p);
  await a.goto(`${BASE}/dashboard/cardapio`);
  await shot(a, 'lista-celular');
  const [store] = await platform(tx => tx`SELECT s.id, s.tenant_id FROM stores s WHERE s.name = ${`Lanchonete cardapio-a ${run}`}`);
  const rows = await platform(tx => tx`SELECT p.name, p.price_cents, p.image_id, (SELECT count(*)::int FROM product_sizes z WHERE z.product_id = p.id) AS sizes,
    (SELECT count(*)::int FROM product_option_groups g WHERE g.product_id = p.id) AS groups FROM products p WHERE p.store_id = ${store.id}`);
  ok(rows.length === 10, '10 produtos gravados');
  ok(rows.every(r => r.image_id), 'todos com foto');
  ok(rows.find(r => r.name === 'X-Burguer')?.price_cents === 2590, 'preço em centavos (25,90 → 2590)');
  ok(rows.find(r => r.name === 'Calabresa')?.sizes === 2 && rows.find(r => r.name === 'X-Bacon')?.groups === 2, 'tamanhos e adicionais vinculados');

  const [img] = await platform(tx => tx`SELECT m.key_small, m.key_large, m.storage FROM media_files m JOIN products p ON p.image_id = m.id WHERE p.store_id = ${store.id} LIMIT 1`);
  ok(img.key_small.startsWith(`t/${store.tenant_id}/`), 'foto em pasta do tenant');
  const res = await a.request.get(`${BASE}/midia/${img.key_large.split('/').pop()}`);
  ok((await a.request.get(`${BASE}/midia/${img.key_large}`)).status() === 404, 'endereço público não aceita o caminho interno (com o tenant)');
  const body = await res.body();
  ok(res.status() === 200 && res.headers()['content-type'] === 'image/webp' && body.subarray(8, 12).toString() === 'WEBP', 'foto servida como WebP');
  ok(!body.includes(Buffer.from('Exif')), 'foto sem metadados');

  console.log('Agilidade no celular');
  const xb = a.getByRole('listitem').filter({ hasText: 'X-Burguer' });
  await xb.getByRole('button', { name: 'Disponível: marcar como esgotado' }).click();
  await a.getByText('Produto marcado como esgotado.').waitFor();
  await xb.getByRole('button', { name: 'Esgotado: marcar como disponível' }).waitFor();
  ok(true, 'esgotado com um toque, direto na lista');
  await xb.getByRole('button', { name: 'Duplicar' }).click();
  await a.getByText('Produto duplicado.').waitFor();
  ok(await a.getByText('X-Burguer (cópia)', { exact: true }).waitFor().then(() => true, () => false), 'duplicar produto');
  a.once('dialog', d => d.accept());
  await a.getByRole('listitem').filter({ hasText: 'X-Burguer (cópia)' }).getByRole('button', { name: 'Arquivar' }).click();
  await a.getByText('Produto arquivado.').waitFor();
  await a.goto(`${BASE}/dashboard/cardapio?ver=arquivados`);
  ok(await a.getByText('X-Burguer (cópia)', { exact: true }).waitFor().then(() => true, () => false), 'arquivado em vez de apagado');
  await a.getByRole('button', { name: 'Restaurar produto' }).click();
  await a.getByText('Produto restaurado.').waitFor();
  ok(true, 'produto restaurado');

  console.log('Preço e auditoria');
  const [xbId] = await platform(tx => tx`SELECT id FROM products WHERE store_id = ${store.id} AND name = 'X-Burguer'`);
  await a.goto(`${BASE}/dashboard/cardapio/produto/${xbId.id}`);
  await a.getByLabel('Preço de venda').fill('27,50');
  await a.getByRole('button', { name: 'Salvar produto' }).click();
  await a.getByText('Produto salvo.').waitFor();
  const [aud] = await platform(tx => tx`SELECT metadata FROM audit_logs WHERE action = 'cardapio.preco_alterado' AND target_id = ${xbId.id}`);
  ok(aud?.metadata?.antes?.base === 2590 && aud?.metadata?.depois?.base === 2750, 'alteração de preço registrada na auditoria (antes e depois)');
  await shot(a, 'editar-produto');

  await a.goto(`${BASE}/dashboard/cardapio/produto/novo`);
  await a.locator('input[name=photo]').setInputFiles(fakeJpg);
  await a.getByLabel('Nome', { exact: true }).fill('Foto falsa');
  await a.getByLabel('Preço de venda').fill('1,00');
  await a.getByRole('button', { name: 'Criar produto' }).click();
  ok(await a.getByText('Formato não aceito').waitFor({ timeout: 10000 }).then(() => true, () => false), 'arquivo que não é imagem é recusado');
  const [{ n: fakes }] = await platform(tx => tx`SELECT count(*)::int AS n FROM products WHERE store_id = ${store.id} AND name = 'Foto falsa'`);
  ok(fakes === 0, 'nada gravado com foto inválida');

  const w = await a.evaluate(() => document.documentElement.scrollWidth);
  ok(w <= 390, 'tela do cardápio cabe no celular');

  console.log('Loja B não vê nem altera o cardápio de A');
  const ctxB = await browser.newContext(phone);
  const b = await ctxB.newPage();
  await signupWithStore(b, 'cardapio-b');
  await b.goto(`${BASE}/dashboard/cardapio`);
  ok(!(await b.getByText('X-Bacon').count()) && !(await b.getByText('Marmita do dia').count()), 'B não vê produtos de A (só o próprio cardápio inicial)');
  const edit = await b.goto(`${BASE}/dashboard/cardapio/produto/${xbId.id}`);
  ok(edit?.status() === 404 || await b.getByText('Página não encontrada').count() > 0, 'B não abre o produto de A pelo endereço');
  await b.goto(`${BASE}/dashboard/cardapio`);
  await newCategory(b, 'Lanches B');
  await b.goto(`${BASE}/dashboard/cardapio/produto/novo`);
  await b.getByLabel('Nome', { exact: true }).fill('Invasor');
  await b.getByLabel('Preço de venda').fill('1,00');
  await b.locator('form', { has: b.locator('input[name=photo]') }).evaluate((f, id) => { const i = document.createElement('input'); i.type = 'hidden'; i.name = 'id'; i.value = id; f.appendChild(i); }, xbId.id);
  await b.getByRole('button', { name: 'Criar produto' }).click();
  ok(await b.getByText('Produto não encontrado.').waitFor({ timeout: 10000 }).then(() => true, () => false), 'B não altera o produto de A trocando o id');
  const [still] = await platform(tx => tx`SELECT name, price_cents FROM products WHERE id = ${xbId.id}`);
  ok(still.name === 'X-Burguer' && still.price_cents === 2750, 'produto de A intacto');
  await shot(b, 'loja-b');
  console.log('\nCardápio: todos os passos passaram.');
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
