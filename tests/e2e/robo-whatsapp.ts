/**
 * Robô do WhatsApp no navegador: conectar o número (WhatsApp falso no lugar da Meta),
 * confirmar o endereço de aviso, cliente manda "oi" e pede atendente, painel avisa e devolve ao robô.
 * O sistema precisa estar rodando com WHATSAPP_GRAPH_URL=http://127.0.0.1:3198.
 */
import { chromium, devices, type Browser, type Page } from 'playwright';
import postgres from 'postgres';
import { FakeWhatsapp, incoming } from '../support/fake-whatsapp';

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:3100';
const SHOTS = process.env.E2E_SCREENSHOTS;
const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
const platform = <T,>(fn: (tx: postgres.TransactionSql) => Promise<T>) => sql.begin(async tx => { await tx`SELECT set_config('app.scope', 'platform', true)`; return fn(tx); }) as Promise<T>;
const run = Date.now().toString(36);
function ok(c: unknown, m: string): asserts c { if (!c) throw new Error('FALHOU: ' + m); console.log('  ✓ ' + m); }
let step = 0;
const shot = async (p: Page, n: string) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/whatsapp-${String(++step).padStart(2, '0')}-${n}.png`, fullPage: true }); };
const seen = (l: ReturnType<Page['getByText']>, timeout = 10000) => l.first().waitFor({ timeout }).then(() => true, () => false);
const tablet = { viewport: { width: 1280, height: 900 }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' };
const phone = { ...devices['iPhone 13'], locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' };

async function signupWithStore(browser: Browser, label: string) {
  const page = await (await browser.newContext(tablet)).newPage();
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
  return { page, store: s as { id: string; slug: string; tenant_id: string } };
}

await sql`DELETE FROM rate_limits`;
const fake = await new FakeWhatsapp().start(Number(process.env.E2E_WHATSAPP_PORT ?? 3198));
const browser = await chromium.launch();
try {
  const { page: a, store } = await signupWithStore(browser, 'robo');
  await platform(tx => tx`UPDATE stores SET is_published = true WHERE id = ${store.id}`);
  const phoneId = `77${Date.now()}`, token = `token-${run}-abcdefghijklmnop`, secret = 'abcdef0123456789abcdef0123456789';
  fake.addNumber(phoneId, token, '+55 11 4000-1234', 'Lanchonete Robô');

  console.log('Conectar o número');
  await a.goto(`${BASE}/dashboard/whatsapp`);
  ok(await seen(a.getByTestId('previa-robo').getByText('Falar com atendente')), 'prévia de como o cliente vê');
  ok(await seen(a.getByTestId('guia-progresso').getByText('0 de 6 etapas')), 'passo a passo começa do zero');
  await shot(a, 'guia-inicio');
  ok(await a.getByTestId('passo-preparar').getAttribute('data-estado') === 'agora', 'primeira etapa é a atual');
  ok(await seen(a.getByTestId('passo-app-meta').getByRole('link', { name: /Abrir a Meta para desenvolvedores/ })), 'link para criar o app na Meta');
  const form = a.getByTestId('form-whatsapp');
  await form.getByLabel('Identificação do número (Phone number ID)').fill(phoneId);
  await form.getByLabel('Token de acesso permanente').fill('token-errado-1234567890');
  await form.getByLabel('Chave secreta do app (App secret)').fill(secret);
  await form.getByRole('button', { name: 'Conectar WhatsApp' }).click();
  ok(await seen(form.getByText(/Token do WhatsApp inválido/)), 'token errado recusado');
  await form.getByLabel('Token de acesso permanente').fill(token);
  await form.getByLabel('Chave secreta do app (App secret)').fill(secret);
  await form.getByRole('button', { name: 'Conectar WhatsApp' }).click();
  ok(await seen(a.getByTestId('numero-whatsapp').getByText('+55 11 4000-1234')), 'número conectado');
  ok(await seen(a.getByText('Falta salvar o aviso na Meta')), 'avisa que falta o passo na Meta');
  ok(await seen(a.getByTestId('guia-progresso').getByText('3 de 6 etapas')), 'três etapas feitas depois de conectar');
  ok(await a.getByTestId('passo-aviso').getAttribute('data-estado') === 'agora', 'etapa atual: avisar a Meta');
  await a.getByTestId('form-testar-conexao').getByRole('button', { name: 'Testar conexão' }).click();
  ok(await seen(a.getByTestId('form-testar-conexao').getByText(/ainda não confirmou o aviso/)), 'testar conexão diz que falta o aviso');
  await a.getByTestId('passo-ia').locator('summary').click();
  ok(await seen(a.getByTestId('bloco-ia').getByText('Ainda não disponível')), 'IA aparece como ainda não disponível sem a chave da plataforma');
  ok(await a.getByTestId('passo-ia').getAttribute('data-estado') === 'bloqueado', 'etapa da IA aguarda a plataforma liberar');
  const persona = a.getByTestId('form-personalidade');
  await persona.getByLabel('Nome do atendente virtual (opcional)').fill('Ana');
  await persona.getByRole('radio', { name: /Descontraído/ }).check();
  await persona.getByRole('button', { name: 'Salvar jeito de falar' }).click();
  ok(await seen(persona.getByText('Pronto: a IA vai se apresentar como Ana.')), 'nome e jeito de falar da IA salvos');
  await shot(a, 'guia-ia');
  const [pa] = await platform(tx => tx`SELECT ai_persona, ai_tone FROM whatsapp_accounts WHERE store_id = ${store.id}`);
  ok(pa.ai_persona === 'Ana' && pa.ai_tone === 'descontraido', 'personalidade gravada no banco');
  const hookUrl = (await a.getByTestId('url-webhook').textContent())!;
  const verify = (await a.getByTestId('token-verificacao').textContent())!;
  const hookPath = new URL(hookUrl).pathname;

  console.log('A Meta confirma o endereço');
  const v = await fetch(`${BASE}${hookPath}?hub.mode=subscribe&hub.verify_token=${encodeURIComponent(verify)}&hub.challenge=424242`);
  ok(v.status === 200 && (await v.text()) === '424242', 'endereço confirmado com o token');
  const bad = await fetch(`${BASE}${hookPath}?hub.mode=subscribe&hub.verify_token=errado&hub.challenge=1`);
  ok(bad.status === 403, 'token de verificação errado recusado');

  console.log('Cliente conversa com o robô');
  const post = async (msg: { text?: string; button?: string }) => {
    const m = incoming(phoneId, secret, '5511912345678', msg, { name: 'Maria Cliente' });
    return fetch(`${BASE}${hookPath}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': m.signature }, body: m.raw });
  };
  ok((await post({ text: 'oi' })).status === 200, 'aviso aceito');
  ok(fake.sent.at(-1)?.type === 'interactive' && fake.sent.at(-1)!.buttons.includes('Ver cardápio'), 'robô respondeu com o menu e os botões');
  await post({ button: 'cardapio' });
  ok(fake.sent.at(-1)!.body.includes(`/loja/${store.slug}`), 'robô mandou o link do cardápio');
  const forged = incoming(phoneId, 'f'.repeat(32), '5511912345678', { text: 'oi' });
  ok((await fetch(`${BASE}${hookPath}`, { method: 'POST', headers: { 'X-Hub-Signature-256': forged.signature }, body: forged.raw })).status === 401, 'aviso com assinatura falsa recusado');
  await post({ button: 'atendente' });
  ok(fake.sent.at(-1)!.body.includes('Avisei a equipe'), 'cliente pediu atendente');

  console.log('Passo a passo concluído');
  await a.goto(`${BASE}/dashboard/whatsapp`);
  ok(await a.getByTestId('passo-aviso').getAttribute('data-estado') === 'feito', 'aviso confirmado pela Meta marca a etapa');
  ok(await a.getByTestId('passo-testar').getAttribute('data-estado') === 'feito', 'mensagem recebida marca o teste como feito');
  await a.getByTestId('passo-aviso').locator('summary').click();
  await a.getByTestId('form-testar-conexao').getByRole('button', { name: 'Testar conexão' }).click();
  ok(await seen(a.getByTestId('form-testar-conexao').getByText(/Tudo certo/)), 'testar conexão confirma que está tudo certo');

  console.log('Painel');
  await a.goto(`${BASE}/dashboard`);
  ok(await seen(a.getByTestId('aviso-whatsapp-inicio')), 'aviso no início do painel');
  await a.getByTestId('aviso-whatsapp-inicio').click();
  await a.waitForURL('**/dashboard/whatsapp');
  ok(await seen(a.getByTestId('aviso-atendente')), 'aviso de atendente na tela do robô');
  ok(await seen(a.getByText('Aviso confirmado pela Meta')), 'endereço aparece como confirmado');
  const list = a.getByTestId('conversas-whatsapp');
  ok(await seen(list.getByText('Maria Cliente')) && await seen(list.getByText('Pediu atendente')), 'conversa marcada');
  await shot(a, 'painel');
  await list.getByRole('button', { name: 'Devolver ao robô' }).click();
  await a.getByTestId('aviso-atendente').waitFor({ state: 'detached', timeout: 10000 });
  ok(!(await list.getByText('Pediu atendente').count()), 'devolvido ao robô: selo e aviso somem');
  await post({ text: 'oi de novo' });
  ok(fake.sent.at(-1)!.type === 'interactive', 'robô volta a responder o cliente');
  console.log('Caixa de atendimento');
  await a.getByRole('link', { name: 'Abrir atendimento', exact: true }).click();
  await a.waitForURL('**/dashboard/atendimento');
  await a.getByLabel('Nome ou número').fill('Maria');
  await a.getByRole('button', { name: 'Buscar', exact: true }).click();
  await a.getByRole('link', { name: /Maria Cliente/ }).click();
  ok(await seen(a.getByRole('heading', { name: 'Maria Cliente', exact: true })), 'histórico filtrado abre pelo nome');
  ok(await seen(a.locator('ol').getByText('oi de novo', { exact: true })), 'mensagem recebida aparece no histórico');
  await a.getByRole('button', { name: 'Assumir conversa' }).click();
  const release = a.getByRole('button', { name: 'Devolver ao robô' });
  await release.waitFor();
  const before = fake.sent.length;
  await post({ text: 'ainda preciso de ajuda' });
  ok(fake.sent.length === before, 'robô fica quieto durante o atendimento manual');
  const replyBox = a.getByLabel('Responder pelo WhatsApp da loja');
  await replyBox.fill('Oi Maria, aqui é da loja. Já vejo seu pedido!');
  fake.nextSendStatus = 400;
  await a.getByRole('button', { name: 'Enviar', exact: true }).click();
  ok(await seen(a.getByText('O WhatsApp recusou a mensagem', { exact: false })), 'avisa quando a Meta recusa');
  ok(await replyBox.inputValue() === 'Oi Maria, aqui é da loja. Já vejo seu pedido!', 'texto não some quando a Meta recusa');
  await a.getByRole('button', { name: 'Enviar', exact: true }).click();
  ok(await seen(a.getByText('Mensagem enviada.', { exact: false })), 'equipe responde pelo painel');
  ok(fake.sent.at(-1)?.body === 'Oi Maria, aqui é da loja. Já vejo seu pedido!', 'resposta sai pelo número do robô');
  ok(await seen(a.locator('ol').getByText('Oi Maria, aqui é da loja. Já vejo seu pedido!')), 'resposta da equipe aparece no histórico');
  ok(await seen(a.locator('ol li', { hasText: 'Já vejo seu pedido' }).getByText('Equipe', { exact: true })), 'mensagem marcada como da equipe');
  await release.click();
  await a.getByRole('button', { name: 'Assumir conversa' }).waitFor();
  await a.goto(`${BASE}/dashboard/whatsapp`);
  await a.getByLabel('Avisar o cliente automaticamente a cada etapa').check();
  await a.getByRole('button', { name: 'Salvar avisos' }).click();
  ok(await seen(a.getByText('Avisos ativados para clientes que autorizarem.')), 'loja ativa avisos');

  const [order] = await platform(tx => tx`
    INSERT INTO orders (tenant_id,store_id,number,channel,fulfillment,customer_name,customer_phone,
      delivery_area_id,area_name,street,street_number,payment_method,subtotal_cents,total_cents,idempotency_key,request_hash)
    SELECT ${store.tenant_id},${store.id},1,'online','entrega','Maria Cliente','11912345678',id,name,'Rua A','12',
      'dinheiro',2400,2400,gen_random_uuid(),'teste' FROM delivery_areas WHERE store_id=${store.id} LIMIT 1 RETURNING id`);
  await a.goto(`${BASE}/dashboard/pedidos/${order.id}`);
  const manual = await a.getByRole('link', { name: /^Avisar cliente/ }).getAttribute('href');
  const track = new URL(manual!).searchParams.get('text')!.match(/https?:\/\/\S+\/pedido\/\S+/)![0];
  const customer = await browser.newPage(phone);
  await customer.goto(BASE + new URL(track).pathname);
  const link = await customer.getByRole('link', { name: 'Ativar avisos pelo WhatsApp' }).getAttribute('href');
  const command = new URL(link!).searchParams.get('text')!;
  await post({ text: command });
  await customer.reload();
  ok(await seen(customer.getByText('Avisos pelo WhatsApp ativados')), 'cliente confirma pelo próprio número');
  const sent = fake.sent.length;
  for (const name of ['Confirmar pedido', 'Começar preparo', 'Marcar como pronto', 'Saiu para entrega']) {
    await a.getByRole('button', { name, exact: true }).click();
    if (name === 'Marcar como pronto' || name === 'Saiu para entrega') {
      const label = name === 'Marcar como pronto' ? 'Pronto' : name;
      ok(await seen(customer.locator('[aria-current="step"]').getByText(label, { exact: true }), 18000), `cliente vê ${label} sem atualizar`);
    }
  }
  const alerts = fake.sent.slice(sent);
  ok(alerts.length === 4 && alerts[2].body.includes('está pronto') && alerts[3].body.includes('saiu para entrega'),
    'quatro avisos automáticos em ordem, incluindo pronto e saída');
  console.log('Robô do WhatsApp OK');
} finally {
  await browser.close();
  await fake.stop();
  await sql.end();
}

/** CPF válido e diferente a cada execução (o teste grátis vale uma vez por CPF ou CNPJ). */
function cpfE2e() {
  const b = Array.from({ length: 9 }, () => Math.floor(Math.random() * 10));
  const dv = (n: number[]) => { const r = (n.reduce((s, x, i) => s + x * (n.length + 1 - i), 0) * 10) % 11; return r === 10 ? 0 : r; };
  const d1 = dv(b);
  return [...b, d1, dv([...b, d1])].join('');
}
