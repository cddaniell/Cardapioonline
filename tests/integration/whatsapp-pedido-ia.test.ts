import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { withPlatform, withTenant } from '@/server/db';
import * as wa from '@/server/whatsapp/service';
import { loadStorefront } from '@/server/storefront/service';
import { orderCatalog } from '@/lib/whatsapp-order';
import { formatCents } from '@/lib/money';
import { setCourtesy } from '@/server/billing/subscription';
import { newOwnerWithStore } from '../support/factory';
import { FakeWhatsapp, incoming } from '../support/fake-whatsapp';
import { FakeAnthropic } from '../support/fake-anthropic';

process.env.APP_ENCRYPTION_KEY ??= 'chave-de-desenvolvimento-com-mais-de-32-caracteres';
const fakeWa = new FakeWhatsapp();
const ai = new FakeAnthropic();
beforeAll(async () => {
  await fakeWa.start(); await ai.start();
  process.env.WHATSAPP_GRAPH_URL = fakeWa.url;
  process.env.ANTHROPIC_BASE_URL = ai.url;
  process.env.ANTHROPIC_API_KEY = 'chave-de-teste-da-anthropic-0000';
  process.env.APP_URL = 'https://cardapio.test';
  process.env.WHATSAPP_AI_GROUP_MS = '0';
});
afterAll(async () => {
  delete process.env.ANTHROPIC_API_KEY; delete process.env.ANTHROPIC_BASE_URL;
  await fakeWa.stop(); await ai.stop();
});
beforeEach(() => { ai.queue = []; });

const SECRET = '0123456789abcdef0123456789abcdef';
let seq = 0;
async function shop(label: string) {
  const s = await newOwnerWithStore(label, { starterMenu: true });
  await withPlatform(tx => tx`UPDATE stores SET is_published = true, accepts_pickup = true WHERE id = ${s.storeId}`);
  const phoneId = `${Date.now()}${++seq}`, token = `token-${randomUUID()}`;
  fakeWa.addNumber(phoneId, token);
  const who = { tenantId: s.tenantId, userId: s.userId, ip: null };
  await wa.connectAccount(who, s.storeId, { phoneNumberId: phoneId, token, appSecret: SECRET });
  await withPlatform(tx => setCourtesy(tx, { userId: s.userId }, s.tenantId, true));
  const [row] = await withPlatform(tx => tx`SELECT a.hook_id, s.slug FROM whatsapp_accounts a JOIN stores s ON s.id = a.store_id WHERE a.store_id = ${s.storeId}`);
  const store = (await withPlatform(tx => loadStorefront(tx, row.slug, null, new Date())))!;
  return { ...s, who, phoneId, hookId: row.hook_id as string, slug: row.slug as string, store, cat: orderCatalog(store) };
}
type Shop = Awaited<ReturnType<typeof shop>>;
const send = (s: Shop, from: string, msg: { text?: string; button?: string; location?: { lat: number; lng: number } }) => {
  const m = incoming(s.phoneId, SECRET, from, msg, { name: 'Maria Cliente' });
  return wa.handleWebhook(s.hookId, m.signature, m.raw);
};
const sentTo = (s: Shop, to: string) => fakeWa.sent.filter(m => m.phoneId === s.phoneId && m.to === to);
const orders = (s: Shop) => withPlatform(tx => tx`SELECT number, total_cents, customer_name, customer_phone, fulfillment, payment_method, status, via_whatsapp, channel FROM orders WHERE store_id = ${s.storeId} ORDER BY number`);

/** Primeiro produto simples (sem tamanho e sem adicional obrigatório) e um com tamanhos, pelos códigos do catálogo. */
function pick(s: Shop) {
  const all = s.store.categories.flatMap(c => c.products.map(p => ({ p, c })));
  const code = (id: string) => [...s.cat.codes.products.entries()].find(([, v]) => v.productId === id)![0];
  const simple = all.find(({ p }) => p.available && !p.sizes.length && p.groups.every(g => g.min === 0))!;
  const sized = all.find(({ p }) => p.available && p.sizes.length && p.groups.every(g => g.min === 0));
  return { simple: { ...simple.p, code: code(simple.p.id) }, sized: sized ? { ...sized.p, code: code(sized.p.id) } : null };
}

describe('IA anota o pedido no WhatsApp', () => {
  it('monta o resumo com os preços do cardápio, e só cria o pedido depois do SIM', async () => {
    const s = await shop('ia-pedido-sim');
    const from = '5511988880001';
    const { simple, sized } = pick(s);
    const itens: { produto: string; tamanho: string | null; sabores: null; adicionais: null; quantidade: number; observacao: string | null }[] = [{ produto: simple.code, tamanho: null, sabores: null, adicionais: null, quantidade: 2, observacao: 'sem cebola' }];
    if (sized) itens.push({ produto: sized.code, tamanho: 'T1', sabores: null, adicionais: null, quantidade: 1, observacao: null });
    ai.queue.push({ resposta: 'Anotei! Confira o resumo:', acao: 'pedido', pedido: { itens, tipo: 'retirada', bairro: null, rua: null, numero: null, complemento: null, referencia: null, pagamento: 'dinheiro', troco: null, nome: null } });
    await send(s, from, { text: 'quero 2 ' + simple.name + ' sem cebola pra retirar, pago em dinheiro' });

    // A IA recebeu o cardápio com códigos (sem ids do banco) e as regras de anotar pedido.
    const sys = ai.requests.at(-1)!.body.system.map(x => x.text).join('\n');
    expect(sys).toContain('Cardápio para anotar pedidos');
    expect(sys).toContain(`${simple.code} ${simple.name}`);
    expect(sys).not.toContain(simple.id);

    const summary = sentTo(s, from).at(-1)!;
    expect(summary.type).toBe('interactive');
    expect(summary.buttons).toEqual(['✅ Sim, confirmar', '✏️ Mudar pedido']);
    const expected = simple.priceCents * 2 + (sized ? sized.sizes[0].priceCents : 0);
    expect(summary.body).toContain(`*1.* 2x ${simple.name}`);
    expect(summary.body).toContain('Obs.: sem cebola');
    expect(summary.body).toContain(`*Total: ${formatCents(expected)}*`);
    expect(summary.body).toContain('Retirada no local');
    expect(summary.body).toContain('👤 Maria Cliente');
    expect(summary.body).toContain('responda *SIM*');
    expect(await orders(s)).toHaveLength(0); // sem SIM, nada de pedido

    // "Ok, mas sem..." não confirma: vai para a IA.
    ai.queue.push({ resposta: 'Claro, o que quer mudar?', acao: 'responder' });
    await send(s, from, { text: 'sim mas tira a cebola' });
    expect(await orders(s)).toHaveLength(0);

    await send(s, from, { text: 'Sim' });
    const [o] = await orders(s);
    expect(o).toMatchObject({ number: 1, total_cents: expected, customer_name: 'Maria Cliente', customer_phone: '11988880001', fulfillment: 'retirada', payment_method: 'dinheiro', status: 'novo', via_whatsapp: true, channel: 'online' });
    const done = sentTo(s, from).at(-1)!;
    expect(done.body).toContain('Pedido nº 1 enviado para a loja');
    expect(done.body).toMatch(/https:\/\/cardapio\.test\/pedido\//);

    // SIM de novo não duplica (o resumo já foi usado).
    ai.queue.push({ resposta: 'Seu pedido já foi enviado 😊', acao: 'responder' });
    await send(s, from, { text: 'sim' });
    expect(await orders(s)).toHaveLength(1);
  });

  it('botão "Sim, confirmar" cria; "Mudar pedido" não cria; código fora do cardápio vira pergunta, sem resumo', async () => {
    const s = await shop('ia-pedido-botao');
    const from = '5511988880002';
    const { simple } = pick(s);
    const draft = (produto: string) => ({ itens: [{ produto, tamanho: null, sabores: null, adicionais: null, quantidade: 1, observacao: null }], tipo: 'retirada', bairro: null, rua: null, numero: null, complemento: null, referencia: null, pagamento: 'pix', troco: null, nome: 'João' });

    ai.queue.push({ resposta: 'Anotei!', acao: 'pedido', pedido: draft('P999') });
    await send(s, from, { text: 'quero um x-tudo gigante' });
    expect(sentTo(s, from).at(-1)!.body).toBe('Um dos itens não está no cardápio de hoje.');
    expect(await withPlatform(tx => tx`SELECT 1 FROM whatsapp_order_drafts WHERE store_id = ${s.storeId}`)).toHaveLength(0);

    ai.queue.push({ resposta: 'Anotei!', acao: 'pedido', pedido: draft(simple.code) });
    await send(s, from, { text: 'então quero ' + simple.name });
    await send(s, from, { button: 'pedido_mudar' });
    expect(sentTo(s, from).at(-1)!.body).toContain('o que você quer mudar');
    expect(await orders(s)).toHaveLength(0);
    await send(s, from, { button: 'pedido_sim' });
    expect(await orders(s)).toHaveLength(1);
  });

  it('entrega que exige localização: pede a localização pelo WhatsApp e usa a que o cliente mandou', async () => {
    const s = await shop('ia-pedido-local');
    const [area] = await withPlatform(tx => tx`INSERT INTO delivery_areas (tenant_id, store_id, name, fee_cents, min_order_cents, eta_minutes)
      VALUES (${s.tenantId}, ${s.storeId}, 'Bairro Teste IA', 500, 0, 40) RETURNING id`);
    await withPlatform(tx => tx`UPDATE stores SET accepts_delivery = true, require_location = true, delivery_mode = 'bairros' WHERE id = ${s.storeId}`);
    const store = (await withPlatform(tx => loadStorefront(tx, s.slug, null, new Date())))!;
    const cat = orderCatalog(store);
    const bairro = [...cat.codes.areas.entries()].find(([, id]) => id === area.id)![0];
    const code = [...cat.codes.products.entries()].find(([, v]) => store.categories.flatMap(c => c.products).find(p => p.id === v.productId && !p.sizes.length && p.groups.every(g => g.min === 0)))![0];
    const from = '5511988880003';
    const pedido = { itens: [{ produto: code, tamanho: null, sabores: null, adicionais: null, quantidade: 1, observacao: null }], tipo: 'entrega', bairro, rua: 'Rua das Flores', numero: '10', complemento: 'casa 2', referencia: null, pagamento: 'dinheiro', troco: 'R$ 200', nome: 'Ana' };
    ai.queue.push({ resposta: 'Anotei!', acao: 'pedido', pedido });
    await send(s, from, { text: 'quero pra entregar' });
    expect(sentTo(s, from).at(-1)!.body).toContain('mande a sua *localização*');

    await send(s, from, { location: { lat: -16.686, lng: -49.264 } });
    ai.queue.push({ resposta: 'Anotei!', acao: 'pedido', pedido });
    await send(s, from, { text: 'mandei' });
    // A IA não vê as coordenadas.
    expect(JSON.stringify(ai.requests.at(-1)!.body.messages)).not.toContain('-16.686');
    const summary = sentTo(s, from).at(-1)!.body;
    expect(summary).toContain(`Entrega (Bairro Teste IA): ${formatCents(500)}`);
    expect(summary).toContain('🛵 Entrega: Rua das Flores, 10 – casa 2');
    expect(summary).toContain(`troco para ${formatCents(20000)}`);
    await send(s, from, { text: 'confirmo' });
    const [o] = await withPlatform(tx => tx`SELECT customer_lat, customer_lng, delivery_fee_cents, change_for_cents, via_whatsapp FROM orders WHERE store_id = ${s.storeId}`);
    expect(o).toMatchObject({ delivery_fee_cents: 500, change_for_cents: 20000, via_whatsapp: true });
    expect(Number(o.customer_lat)).toBeCloseTo(-16.686, 5);
  });

  it('loja que desligou "anotar pedidos": a IA não recebe o cardápio com códigos e SIM não cria nada', async () => {
    const s = await shop('ia-pedido-desligado');
    await withTenant(s.tenantId, tx => wa.setAiOrders(tx, s.storeId, s.who, false));
    ai.queue.push({ resposta: 'Peça pelo link!', acao: 'cardapio' });
    await send(s, '5511988880004', { text: 'quero pedir' });
    expect(ai.requests.at(-1)!.body.system.map(x => x.text).join('\n')).not.toContain('Cardápio para anotar pedidos');
    ai.queue.push({ resposta: 'Ok!', acao: 'responder' });
    await send(s, '5511988880004', { text: 'sim' });
    expect(await orders(s)).toHaveLength(0);
  });

  it('retomada: quem recebeu o link e sumiu ganha UMA oferta de pedir pela conversa; resumo sem SIM ganha UM lembrete', async () => {
    const s = await shop('ia-retomada');
    const from = '5511988880005';
    ai.queue.push({ resposta: 'Aqui está o nosso cardápio 😊 Se tiver dificuldade, me avise!', acao: 'cardapio' });
    await send(s, from, { text: 'quero fazer um pedido' });
    expect(sentTo(s, from).at(-1)!.body).toContain('/loja/');
    const before = sentTo(s, from).length;
    expect(await wa.chaseCustomers(new Date(Date.now() + 5 * 60_000))).toBe(0); // cedo demais
    await wa.chaseCustomers(new Date(Date.now() + 16 * 60_000));
    const nudges = sentTo(s, from).slice(before);
    expect(nudges).toHaveLength(1);
    expect(nudges[0].body).toContain('anoto o seu pedido aqui mesmo pela conversa');
    await wa.chaseCustomers(new Date(Date.now() + 40 * 60_000));
    expect(sentTo(s, from).length).toBe(before + 1); // não insiste

    // Cliente diz que não conseguiu: a IA anota; resumo parado ganha um lembrete, uma vez.
    const { simple } = pick(s);
    ai.queue.push({ resposta: 'Anotei!', acao: 'pedido', pedido: { itens: [{ produto: simple.code, tamanho: null, sabores: null, adicionais: null, quantidade: 1, observacao: null }], tipo: 'retirada', bairro: null, rua: null, numero: null, complemento: null, referencia: null, pagamento: 'dinheiro', troco: null, nome: 'Rita' } });
    await send(s, from, { text: 'não consegui entrar no link, quero um ' + simple.name });
    const n = sentTo(s, from).length;
    await wa.chaseCustomers(new Date(Date.now() + 11 * 60_000));
    const lembrete = sentTo(s, from).slice(n);
    expect(lembrete).toHaveLength(1);
    expect(lembrete[0].body).toContain('Oi, Rita!');
    expect(lembrete[0].buttons).toEqual(['✅ Sim, confirmar', '✏️ Mudar pedido']);
    await wa.chaseCustomers(new Date(Date.now() + 15 * 60_000));
    expect(sentTo(s, from).length).toBe(n + 1);
    await send(s, from, { text: 'sim' });
    expect(await orders(s)).toHaveLength(1);
  });

  it('retomada não fala com quem já pediu pelo link nem com conversa em atendimento humano', async () => {
    const s = await shop('ia-retomada-nao');
    const a = '5511988880006', b = '5511988880007';
    for (const from of [a, b]) { ai.queue.push({ resposta: 'Cardápio:', acao: 'cardapio' }); await send(s, from, { text: 'cardápio' }); }
    // a: fez pedido (simulado direto no banco com o telefone dele)
    await withPlatform(tx => tx`UPDATE whatsapp_conversations SET human_until = now() + interval '2 hours' WHERE store_id = ${s.storeId} AND wa_id = ${b}`);
    const { simple } = pick(s);
    const { placeOrder } = await import('@/server/orders/checkout');
    const { checkoutSchema } = await import('@/lib/order-validation');
    await withPlatform(tx => placeOrder(tx, s.slug, checkoutSchema.parse({
      idempotencyKey: randomUUID(), expectedTotalCents: simple.priceCents, items: [{ productId: simple.id, options: [], quantity: 1, notes: '' }],
      name: 'Zé', phone: '11988880006', fulfillment: 'retirada', areaId: null, street: '', streetNumber: '', payment: 'dinheiro', changeFor: '',
    }), { ip: null }));
    expect(await orders(s)).toHaveLength(1);
    const before = fakeWa.sent.length;
    await wa.chaseCustomers(new Date(Date.now() + 16 * 60_000));
    const sent = fakeWa.sent.slice(before).filter(m => m.phoneId === s.phoneId);
    expect(sent.filter(m => m.to === b)).toHaveLength(0);
    expect(sent.filter(m => m.to === a)).toHaveLength(0);
  });

  it('pedido feito pela conversa já recebe os avisos ali, se a loja usa avisos; e o cliente pode parar', async () => {
    const s = await shop('ia-pedido-avisos');
    await withPlatform(tx => tx`UPDATE whatsapp_accounts SET order_alerts = true, webhook_verified_at = now() WHERE store_id = ${s.storeId}`);
    const from = '5511988880008';
    const { simple } = pick(s);
    ai.queue.push({ resposta: 'Anotei!', acao: 'pedido', pedido: { itens: [{ produto: simple.code, tamanho: null, sabores: null, adicionais: null, quantidade: 1, observacao: null }], tipo: 'retirada', bairro: null, rua: null, numero: null, complemento: null, referencia: null, pagamento: 'dinheiro', troco: null, nome: 'Bia' } });
    await send(s, from, { text: 'quero um ' + simple.name });
    await send(s, from, { text: 'sim' });
    expect(sentTo(s, from).at(-1)!.body).toContain('PARAR AVISOS #1');
    const [o] = await orders(s);
    const { changeStatus } = await import('@/server/orders/admin');
    const [{ id }] = await withPlatform(tx => tx`SELECT id FROM orders WHERE store_id = ${s.storeId}`);
    await withTenant(s.tenantId, tx => changeStatus(tx, s.storeId, s.who, id, 'novo', 'confirmado'));
    const { drainWhatsappStore } = await import('@/server/whatsapp/outbox');
    await drainWhatsappStore(s.tenantId, s.storeId);
    expect(sentTo(s, from).at(-1)!.body).toContain('confirmou seu pedido #1');
    expect(o.via_whatsapp).toBe(true);
    await send(s, from, { text: 'PARAR AVISOS #1' });
    expect((await withPlatform(tx => tx`SELECT stopped_at FROM whatsapp_order_alerts WHERE order_id = ${id}`))[0].stopped_at).not.toBeNull();
  });
});
