/**
 * Etapa 2 no navegador, em tela de celular: a loja cadastra logo, capa, horários, data especial,
 * bairros e pagamento, pausa os pedidos, publica; o cliente abre a vitrine, busca sem acento,
 * vê esgotado e adicionais. Outra loja não vê nem altera nada. Roda contra E2E_BASE_URL.
 */
import { chromium, devices, type Page } from 'playwright';
import { join } from 'node:path';
import postgres from 'postgres';

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:3100';
const SHOTS = process.env.E2E_SCREENSHOTS;
const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
const platform = <T,>(fn: (tx: postgres.TransactionSql) => Promise<T>) => sql.begin(async tx => { await tx`SELECT set_config('app.scope', 'platform', true)`; return fn(tx); }) as Promise<T>;
const run = Date.now().toString(36);
function ok(c: unknown, m: string): asserts c { if (!c) throw new Error('FALHOU: ' + m); console.log('  ✓ ' + m); }
let step = 0;
const shot = async (p: Page, n: string) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/vitrine-${String(++step).padStart(2, '0')}-${n}.png`, fullPage: true }); };
const seen = (l: ReturnType<Page['getByText']>, timeout = 10000) => l.first().waitFor({ timeout }).then(() => true, () => false);

const IMG = join(import.meta.dirname, '../../public/img');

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
  await page.getByLabel('Nome fantasia').fill(`Açaiteria ${label} ${run}`);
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
  const [s] = await platform(tx => tx`SELECT s.id, s.slug, s.tenant_id FROM stores s WHERE s.name = ${`Açaiteria ${label} ${run}`}`);
  await platform(tx => tx`UPDATE users SET email_verified_at = now() WHERE email = ${`${label}-${run}@exemplo.test`}`);
  return s as { id: string; slug: string; tenant_id: string };
}

/** Cardápio mínimo direto no banco (o cadastro pela tela já é coberto por cardapio.ts). */
async function seedMenu(store: { id: string; tenant_id: string }) {
  await platform(async tx => {
    // A loja nasce com o cardápio inicial (X-Burguer, refrigerante, setor Centro); este teste monta o próprio.
    await tx`DELETE FROM products WHERE store_id = ${store.id}`; await tx`DELETE FROM menu_categories WHERE store_id = ${store.id}`; await tx`DELETE FROM delivery_areas WHERE store_id = ${store.id}`;
    const [cat] = await tx`INSERT INTO menu_categories (tenant_id, store_id, name, position) VALUES (${store.tenant_id}, ${store.id}, 'Açaí', 1) RETURNING id`;
    const [cat2] = await tx`INSERT INTO menu_categories (tenant_id, store_id, name, position) VALUES (${store.tenant_id}, ${store.id}, 'Bebidas', 2) RETURNING id`;
    const [g] = await tx`INSERT INTO option_groups (tenant_id, store_id, name, min_choices, max_choices) VALUES (${store.tenant_id}, ${store.id}, 'Coberturas', 0, 3) RETURNING id`;
    await tx`INSERT INTO option_items (tenant_id, store_id, group_id, name, price_cents, position) VALUES
      (${store.tenant_id}, ${store.id}, ${g.id}, 'Granola', 200, 1), (${store.tenant_id}, ${store.id}, ${g.id}, 'Leite condensado', 300, 2)`;
    const [p1] = await tx`INSERT INTO products (tenant_id, store_id, category_id, name, description, price_cents, is_featured, position)
      VALUES (${store.tenant_id}, ${store.id}, ${cat.id}, 'Açaí 500 ml', 'Açaí cremoso batido na hora.', 2200, true, 1) RETURNING id`;
    await tx`INSERT INTO product_option_groups (tenant_id, store_id, product_id, group_id) VALUES (${store.tenant_id}, ${store.id}, ${p1.id}, ${g.id})`;
    await tx`INSERT INTO products (tenant_id, store_id, category_id, name, price_cents, is_available, position) VALUES (${store.tenant_id}, ${store.id}, ${cat.id}, 'Açaí 1 litro', 3800, false, 2)`;
    await tx`INSERT INTO products (tenant_id, store_id, category_id, name, price_cents, position) VALUES (${store.tenant_id}, ${store.id}, ${cat2.id}, 'Água mineral', 400, 1)`;
  });
}

await sql`DELETE FROM rate_limits`;
const browser = await chromium.launch();
try {
  const phone = { ...devices['iPhone 13'], locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' };
  const a = await (await browser.newContext(phone)).newPage();
  console.log('Loja A configura a vitrine pelo celular');
  const storeA = await signupWithStore(a, 'vitrine-a');
  await seedMenu(storeA);

  await a.goto(`${BASE}/dashboard`);
  await a.getByRole('link', { name: 'Trocar logo e capa' }).click();
  await a.waitForURL(/configuracoes#logo-capa/);
  ok(await seen(a.getByTestId('medidas-capa').getByText('1600 × 600 pixels')) && await seen(a.getByTestId('medidas-logo').getByText('512 × 512 pixels')), 'atalho leva para logo e capa, com as medidas ideais');
  ok(await seen(a.getByTestId('previa-capa-logo')), 'mostra como a capa e a logo ficam no cardápio');
  const logoForm = a.locator('form', { has: a.locator('input[name=which][value=logo]') });
  await logoForm.locator('input[name=photo]').setInputFiles(join(IMG, 'ilustracoes/acai.webp'));
  await logoForm.getByRole('button', { name: 'Salvar logo' }).click();
  ok(await seen(a.getByText('Logo atualizado.')), 'logo enviado');
  const capaForm = a.locator('form', { has: a.locator('input[name=which][value=capa]') });
  await capaForm.locator('input[name=photo]').setInputFiles(join(IMG, 'principal.webp'));
  await capaForm.getByRole('button', { name: 'Salvar capa' }).click();
  ok(await seen(a.getByText('Capa atualizada.')), 'capa enviada');
  ok(await a.getByTestId('previa-capa-logo').locator('img').count() === 2, 'a prévia passa a mostrar a capa e a logo enviadas');

  console.log('Horários');
  await a.goto(`${BASE}/dashboard/configuracoes/horarios`);
  ok(await seen(a.getByText('Sem horário cadastrado')), 'loja sem horário avisa');
  ok(await seen(a.getByTestId('fuso-calculado').getByText('Escolha o estado e a cidade')), 'pede estado e cidade para acertar o fuso');
  await a.getByRole('combobox', { name: 'Estado' }).selectOption('SP');
  await a.getByRole('textbox', { name: 'Cidade' }).fill('São Paulo');
  await a.getByRole('textbox', { name: 'Cidade' }).blur();
  ok(await seen(a.getByTestId('fuso-calculado').getByText('Brasília', { exact: false })), 'São Paulo/SP: fuso de Brasília');
  await a.getByRole('button', { name: 'Abrir no domingo' }).click();
  await a.getByLabel('Domingo: abre (turno 1)').selectOption('00:00');
  await a.getByLabel('Domingo: fecha (turno 1)').selectOption('00:00');
  await a.getByRole('button', { name: 'Copiar para todos os dias' }).click();
  await a.getByRole('button', { name: 'Outro turno' }).first().click();   // domingo: segundo turno encavalado
  ok(await seen(a.getByText('Domingo: há turnos encavalados.')), 'tela avisa turno encavalado antes de salvar');
  await a.getByRole('button', { name: 'Salvar horários' }).click();
  ok(await seen(a.getByText('Domingo: há turnos encavalados.').last()), 'servidor também recusa turno encavalado');
  await a.getByRole('button', { name: 'Remover turno 2 de Domingo' }).click();
  await a.getByRole('button', { name: 'Salvar horários' }).click();
  ok(await seen(a.getByText('Horários salvos.')), 'horários salvos (24 h, virando a meia-noite)');
  const [{ n: shifts }] = await platform(tx => tx`SELECT count(*)::int AS n FROM business_hours WHERE store_id = ${storeA.id}`);
  ok(shifts === 7, '7 turnos gravados');
  await a.reload();
  ok(await seen(a.getByTestId('situacao').getByText('Aberta agora')), 'situação: aberta agora');
  // Estado e cidade acertam o fuso sozinhos; depois de salvar, a tela mostra o que foi salvo.
  await a.getByRole('combobox', { name: 'Estado' }).selectOption('TO');
  await a.getByRole('textbox', { name: 'Cidade' }).fill('Palmas');
  await a.getByRole('textbox', { name: 'Cidade' }).blur();
  ok(await seen(a.getByTestId('fuso-calculado').getByText('Tocantins')), 'Palmas/TO: fuso do Tocantins');
  await a.getByLabel('Segunda: abre (turno 1)').selectOption('18:00');
  await a.getByRole('button', { name: 'Salvar horários' }).click();
  await seen(a.getByText('Horários salvos.'));
  await a.waitForTimeout(500);
  ok(await a.getByLabel('Segunda: abre (turno 1)').inputValue() === '18:00' && await a.getByRole('combobox', { name: 'Estado' }).inputValue() === 'TO' && await a.getByRole('textbox', { name: 'Cidade' }).inputValue() === 'Palmas', 'depois de salvar, a tela mostra horário, estado e cidade salvos');
  await a.getByRole('button', { name: 'Salvar horários' }).click();
  await a.waitForTimeout(1500);
  const [tzRow] = await platform(tx => tx`SELECT timezone, city, state FROM stores WHERE id = ${storeA.id}`);
  const [mon] = await platform(tx => tx`SELECT to_char(opens_at, 'HH24:MI') AS o FROM business_hours WHERE store_id = ${storeA.id} AND weekday = 1`);
  ok(tzRow.timezone === 'America/Araguaina' && tzRow.city === 'Palmas' && tzRow.state === 'TO' && mon.o === '18:00', 'grava cidade, estado e o fuso certo; salvar de novo não muda nada');
  await a.getByRole('combobox', { name: 'Estado' }).selectOption('AM');
  await a.getByRole('textbox', { name: 'Cidade' }).fill('Tabatinga');
  await a.getByRole('textbox', { name: 'Cidade' }).blur();
  ok(await seen(a.getByTestId('fuso-calculado').getByText('horário do Acre', { exact: false })), 'Tabatinga/AM: horário do Acre');
  await a.getByRole('combobox', { name: 'Estado' }).selectOption('SP');
  await a.getByRole('textbox', { name: 'Cidade' }).fill('São Paulo');
  await a.getByRole('textbox', { name: 'Cidade' }).blur();
  await a.getByLabel('Segunda: abre (turno 1)').selectOption('00:00');
  await a.getByRole('button', { name: 'Salvar horários' }).click();
  await a.waitForTimeout(1500);

  await a.getByLabel('Data').fill('2099-12-25');
  await a.getByLabel('Motivo (opcional)').fill('Natal');
  await a.getByRole('button', { name: 'Adicionar data especial' }).click();
  ok(await seen(a.getByText('Data especial salva.')), 'data especial (feriado fechado) salva');
  await a.getByLabel('Data').fill('2020-01-01');
  await a.getByRole('button', { name: 'Adicionar data especial' }).click();
  ok(await seen(a.getByText('Escolha hoje ou uma data futura.')), 'data passada recusada');
  await shot(a, 'horarios');

  console.log('Entrega e pagamento');
  await a.goto(`${BASE}/dashboard/configuracoes/entrega`);
  await a.getByRole('button', { name: 'Salvar entrega e pagamento' }).click();
  ok(await seen(a.getByText('cadastre pelo menos um bairro ativo')), 'entrega sem bairro é recusada');
  await a.getByRole('button', { name: 'Adicionar bairro' }).click();
  await a.getByLabel('Bairro 1', { exact: true }).fill('Centro');
  await a.getByLabel('Taxa 1', { exact: true }).fill('5,00');
  await a.getByRole('button', { name: 'Adicionar bairro' }).click();
  await a.getByLabel('Bairro 2', { exact: true }).fill('Jardim América');
  await a.getByLabel('Taxa 2', { exact: true }).fill('8,50');
  await a.getByLabel('Mínimo 2', { exact: true }).fill('30');
  await a.getByLabel('Tempo 2', { exact: true }).fill('60');
  await a.getByLabel('Cartão (maquininha)').uncheck();
  await a.getByRole('button', { name: 'Salvar entrega e pagamento' }).click();
  ok(await seen(a.getByText('Entrega e pagamento salvos.')), 'bairros e pagamento salvos');
  const areas = await platform(tx => tx`SELECT name, fee_cents, min_order_cents, eta_minutes FROM delivery_areas WHERE store_id = ${storeA.id} ORDER BY position`);
  ok(areas.length === 2 && areas[1].fee_cents === 850 && areas[1].min_order_cents === 3000 && areas[1].eta_minutes === 60, 'taxa e mínimo em centavos (8,50 → 850)');
  ok(await a.evaluate(() => document.documentElement.scrollWidth) <= 390, 'tela de entrega cabe no celular');
  await shot(a, 'entrega');

  console.log('Pausa e publicação');
  await a.goto(`${BASE}/dashboard`);
  await a.getByRole('button', { name: '30 min' }).click();
  ok(await seen(a.getByText('Pedidos pausados.')), 'pedidos pausados por 30 min com um toque');
  await a.getByRole('button', { name: 'Publicar cardápio' }).click();
  ok(await seen(a.getByText('Cardápio publicado.')), 'cardápio publicado');

  console.log('Cliente abre a vitrine');
  const c = await (await browser.newContext(phone)).newPage();
  const res = await c.goto(`${BASE}/loja/${storeA.slug}`);
  ok(res?.status() === 200, 'vitrine pública abre');
  ok(await seen(c.getByTestId('situacao-loja').getByText('Pedidos pausados')), 'cliente vê que os pedidos estão pausados');
  await a.getByRole('button', { name: 'Voltar a receber pedidos' }).click();
  ok(await seen(a.getByText('Pedidos retomados.')), 'loja retoma os pedidos');
  await c.reload();
  ok(await seen(c.getByTestId('situacao-loja').getByText('Aberta agora')), 'cliente vê "Aberta agora"');
  const html = await c.content();
  ok(!html.includes(storeA.tenant_id), 'página pública não mostra o id interno da loja');
  ok(await c.locator(`meta[property="og:image"]`).getAttribute('content').then(v => !!v && v.includes('/midia/')), 'link compartilhado usa a capa da loja');
  ok(await seen(c.getByTestId('resumo-loja').getByText('a partir de R$ 5,00')), 'resumo da entrega');
  ok(await c.getByRole('button', { name: /Açaí 1 litro.*Esgotado/ }).isVisible(), 'produto esgotado aparece marcado');
  await shot(c, 'cliente-vitrine');

  await c.getByPlaceholder('Buscar no cardápio').fill('agua');
  ok(await seen(c.getByRole('button', { name: /Água mineral/ })), 'busca sem acento encontra "Água mineral"');
  ok(!(await c.getByRole('button', { name: /Açaí 500 ml/ }).count()), 'busca filtra o resto');
  await c.getByPlaceholder('Buscar no cardápio').fill('xyz');
  ok(await seen(c.getByText('Nada encontrado')), 'busca sem resultado orienta');
  await c.getByRole('button', { name: 'Limpar busca' }).click();

  await c.getByRole('button', { name: /^Açaí 500 ml/ }).last().click();
  const dlg = c.getByRole('dialog');
  ok(await seen(dlg.getByText('Coberturas')), 'detalhe do produto mostra os adicionais');
  ok(await seen(dlg.getByText('+ R$ 3,00')), 'preço do adicional');
  ok(await dlg.getByRole('button', { name: /^Adicionar/ }).isVisible(), 'botão de adicionar ao carrinho');
  await shot(c, 'cliente-produto');
  await dlg.getByRole('button', { name: 'Voltar ao cardápio' }).click();
  ok(await c.getByRole('link', { name: 'Falar com a loja no WhatsApp' }).getAttribute('href').then(h => !!h?.startsWith('https://wa.me/5511977776666?text=')), 'botão do WhatsApp com o número da loja');
  ok(await seen(c.getByTestId('dica-como-pedir')), 'dica de como pedir na primeira visita');
  ok(!(await c.getByRole('button', { name: 'Pôr Açaí 1 litro no carrinho' }).count()), 'produto esgotado não tem o botão +');
  await c.getByRole('button', { name: 'Pôr Água mineral no carrinho' }).click();
  ok(await seen(c.getByRole('link', { name: /Ver carrinho \(1\)/ })), 'botão + põe produto simples direto no carrinho');
  const contador = c.getByRole('group', { name: 'Quantidade de Água mineral' });
  ok(await seen(contador.getByText('1', { exact: true })), 'depois do +, aparece o contador com a quantidade');
  await c.getByRole('button', { name: 'Pôr mais uma Água mineral' }).click();
  ok(await seen(c.getByRole('link', { name: /Ver carrinho \(2\)/ })) && await seen(contador.getByText('2', { exact: true })), 'o + do contador soma mais uma');
  if (process.env.E2E_SCREENSHOTS) await contador.locator('xpath=ancestor::li').screenshot({ path: `${process.env.E2E_SCREENSHOTS}/vitrine-contador.png` });
  await c.getByRole('button', { name: 'Tirar uma Água mineral' }).click();
  ok(await seen(contador.getByText('1', { exact: true })), 'o − tira uma');
  await c.getByRole('button', { name: 'Tirar Água mineral do carrinho' }).click();
  ok(await seen(c.getByRole('button', { name: 'Pôr Água mineral no carrinho' })) && !(await contador.count()) && !(await c.getByRole('link', { name: /Ver carrinho/ }).count()), 'em zero, o contador some e volta só o +');
  await c.getByRole('button', { name: 'Pôr Água mineral no carrinho' }).click();
  ok(await seen(c.getByRole('link', { name: /Ver carrinho \(1\)/ })), 'pôr de novo volta para 1');
  ok(!(await c.getByTestId('dica-como-pedir').count()), 'dica some depois do primeiro item');
  await c.getByText(/Bairros atendidos e taxas/).click();
  ok(await seen(c.getByText('R$ 8,50 · 60 min · mínimo R$ 30,00')), 'bairros com taxa, tempo e mínimo');
  ok(await seen(c.getByText('Dinheiro · Pix')), 'formas de pagamento (sem cartão)');
  ok(await c.evaluate(() => document.documentElement.scrollWidth) <= 390, 'vitrine cabe no celular');

  console.log('Loja B não vê nem altera nada de A');
  const b = await (await browser.newContext(phone)).newPage();
  const storeB = await signupWithStore(b, 'vitrine-b');
  await b.goto(`${BASE}/dashboard/configuracoes/entrega`);
  // B só tem o próprio setor inicial (Centro); nada de Jardim América, que é de A.
  ok(await b.getByLabel('Bairro 1', { exact: true }).inputValue() === 'Centro' && !(await b.getByLabel('Bairro 2', { exact: true }).count()), 'B não vê os bairros de A');
  await b.goto(`${BASE}/dashboard/configuracoes/horarios`);
  ok(await seen(b.getByText('Sem horário cadastrado')), 'B não vê os horários de A');
  const [special] = await platform(tx => tx`SELECT id FROM special_days WHERE store_id = ${storeA.id}`);
  await b.getByRole('button', { name: 'Adicionar data especial' }).waitFor();
  // Monta um formulário de remoção apontando para a data especial de A.
  await b.getByLabel('Data').fill('2099-01-01');
  await b.getByRole('button', { name: 'Adicionar data especial' }).click();
  await seen(b.getByText('Data especial salva.'));
  await b.locator('form', { has: b.locator('input[name=id]') }).first().evaluate((f, id) => { (f.querySelector('input[name=id]') as HTMLInputElement).value = id; }, special.id);
  await b.getByRole('button', { name: /^Remover/ }).first().click();
  ok(await seen(b.getByText('Data não encontrada.')), 'B não remove a data especial de A trocando o id');
  const [{ n: stillThere }] = await platform(tx => tx`SELECT count(*)::int AS n FROM special_days WHERE id = ${special.id}`);
  ok(stillThere === 1, 'data especial de A intacta');
  const anonB = await c.goto(`${BASE}/loja/${storeB.slug}`);
  ok(anonB?.status() === 404, 'loja B não publicada continua fora do ar');
  console.log('\nVitrine: todos os passos passaram.');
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
