import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as orders from '@/server/orders/admin';
import { alertOption, alertCommand, orderAlertHistory, queueOrderAlert } from '@/server/whatsapp/order-alerts';
import { randomUUID } from 'node:crypto';
import { withPlatform, withTenant } from '@/server/db';
import { drainWhatsappStore } from '@/server/whatsapp/outbox';
import * as wa from '@/server/whatsapp/service';
import * as pos from '@/server/pos/service';
import { counterSaleSchema } from '@/lib/pos-validation';
import { newOwnerWithStore } from '../support/factory';
import { FakeWhatsapp, echo, incoming } from '../support/fake-whatsapp';
import { receipt } from '../support/fake-whatsapp';

process.env.APP_ENCRYPTION_KEY ??= 'chave-de-desenvolvimento-com-mais-de-32-caracteres';
const fake = new FakeWhatsapp();
beforeAll(async () => { await fake.start(); process.env.WHATSAPP_GRAPH_URL = fake.url; });
afterAll(() => fake.stop());

const SECRET = '0123456789abcdef0123456789abcdef';
let seq = 0;
async function shop(label: string, publish = true) {
  const s = await newOwnerWithStore(label, { starterMenu: true });
  if (publish) await withPlatform(tx => tx`UPDATE stores SET is_published = true WHERE id = ${s.storeId}`);
  const phoneId = `${Date.now()}${++seq}`;
  const token = `token-${randomUUID()}`;
  fake.addNumber(phoneId, token);
  const who = { tenantId: s.tenantId, userId: s.userId, ip: null };
  await wa.connectAccount(who, s.storeId, { phoneNumberId: phoneId, token, appSecret: SECRET });
  const hookId = (await withPlatform(tx => tx`SELECT hook_id FROM whatsapp_accounts WHERE store_id = ${s.storeId}`))[0].hook_id as string;
  return { ...s, who, phoneId, token, hookId };
}
type Shop = Awaited<ReturnType<typeof shop>>;
const send = (s: Shop, from: string, msg: { text?: string; button?: string }, opts: { id?: string; at?: Date } = {}) => {
  const m = incoming(s.phoneId, SECRET, from, msg, opts);
  return wa.handleWebhook(s.hookId, m.signature, m.raw);
};
const sentTo = (s: Shop, to: string) => fake.sent.filter(m => m.phoneId === s.phoneId && m.to === to);

describe('robô do WhatsApp', () => {
  it('filtra a caixa de atendimento, isola histórico e descarta o envio pendente ao assumir', async () => {
    const s = await shop('wa-atendimento');
    const other = await shop('wa-atendimento-isolamento');
    const from = '5511999991478';
    const id = 'wamid.atendimento.teste';
    fake.nextSendStatus = 429;
    await send(s, from, { text: 'oi' }, { id });
    const [conversation] = await withTenant(s.tenantId, tx => wa.listConversations(tx, s.storeId, 50, { query: '(11) 99999-1478', waiting: false }));
    expect(conversation?.waId).toBe(from);
    expect(await withTenant(other.tenantId, tx => wa.conversationHistory(tx, s.storeId, conversation.id, 1))).toBeNull();
    await expect(withTenant(other.tenantId, tx => wa.takeConversation(tx, s.storeId, other.who, conversation.id))).rejects.toThrow('Conversa não encontrada.');
    await withTenant(s.tenantId, tx => wa.takeConversation(tx, s.storeId, s.who, conversation.id));
    expect(await withTenant(s.tenantId, tx => wa.listConversations(tx, s.storeId, 50, { query: '', waiting: true }))).toHaveLength(1);
    await drainWhatsappStore(s.tenantId, s.storeId);
    await send(s, from, { text: 'Ainda preciso de ajuda' });
    expect(sentTo(s, from)).toHaveLength(0);
    const history = await withTenant(s.tenantId, tx => wa.conversationHistory(tx, s.storeId, conversation.id, 1));
    expect(history?.messages.map(message => message.body)).toEqual(['oi', 'Ainda preciso de ajuda']);
    await withTenant(s.tenantId, tx => wa.releaseConversation(tx, s.storeId, s.who, conversation.id));
    expect(await withTenant(s.tenantId, tx => wa.listConversations(tx, s.storeId, 50, { query: '', waiting: true }))).toHaveLength(0);
  });

  it('a equipe responde pelo painel pelo número do robô, dentro das 24 horas', async () => {
    const s = await shop('wa-resposta-equipe');
    const other = await shop('wa-resposta-equipe-isolamento');
    const from = '5511999992580';
    await send(s, from, { text: 'oi' });
    await drainWhatsappStore(s.tenantId, s.storeId);
    const [conversation] = await withTenant(s.tenantId, tx => wa.listConversations(tx, s.storeId, 50, { query: '', waiting: false }));
    const before = sentTo(s, from).length;
    await expect(withTenant(other.tenantId, tx => wa.staffReply(tx, other.storeId, other.who, conversation.id, 'oi'))).rejects.toThrow('Conversa não encontrada.');
    await expect(withTenant(s.tenantId, tx => wa.staffReply(tx, s.storeId, s.who, conversation.id, '   '))).rejects.toThrow('Escreva');
    const ref = await withTenant(s.tenantId, tx => wa.staffReply(tx, s.storeId, s.who, conversation.id, 'Olá! Aqui é a Ana da loja.'));
    expect(await wa.sendStaffReplyNow(s.tenantId, s.storeId, ref)).toBe('enviada');
    const out = sentTo(s, from);
    expect(out).toHaveLength(before + 1);
    expect(out.at(-1)?.body).toBe('Olá! Aqui é a Ana da loja.');
    const history = await withTenant(s.tenantId, tx => wa.conversationHistory(tx, s.storeId, conversation.id, 1));
    expect(history?.messages.at(-1)).toMatchObject({ direction: 'enviada', by_staff: true, body: 'Olá! Aqui é a Ana da loja.' });
    expect(history?.conversation.human_until?.getTime()).toBeGreaterThan(Date.now());
    await send(s, from, { text: 'obrigado' });
    await drainWhatsappStore(s.tenantId, s.storeId);
    expect(sentTo(s, from)).toHaveLength(before + 1);
    await withPlatform(tx => tx`UPDATE whatsapp_conversations SET last_in_at = now() - interval '25 hours' WHERE id = ${conversation.id}`);
    await expect(withTenant(s.tenantId, tx => wa.staffReply(tx, s.storeId, s.who, conversation.id, 'oi de novo'))).rejects.toThrow('24 horas');
  });

  it('conecta pelo Facebook: mesmo número do app (coexistência) e número novo', async () => {
    const env = { META_APP_ID: '1234567890', META_APP_SECRET: 'fedcba9876543210fedcba9876543210', META_ES_CONFIG_ID: '9876543210' };
    expect(wa.metaApp({})).toBeNull();
    Object.assign(process.env, env);
    try {
      // Mesmo número do app WhatsApp Business: não registra na API (continua no celular).
      const s = await newOwnerWithStore('wa-facebook-coexistencia', { starterMenu: true });
      await withPlatform(tx => tx`UPDATE stores SET is_published = true WHERE id = ${s.storeId}`);
      const who = { tenantId: s.tenantId, userId: s.userId, ip: null };
      const phoneId = `${Date.now()}${++seq}`, token = `token-${randomUUID()}`;
      fake.addNumber(phoneId, token);
      fake.signupCodes.set('codigo-coexistencia-123', { token, appId: env.META_APP_ID, appSecret: env.META_APP_SECRET });
      await expect(wa.connectViaFacebook(who, s.storeId, { code: 'codigo-errado-000', wabaId: '55500011', phoneNumberId: phoneId, coexistence: true })).rejects.toThrow('login');
      await wa.connectViaFacebook(who, s.storeId, { code: 'codigo-coexistencia-123', wabaId: '55500011', phoneNumberId: phoneId, coexistence: true });
      const [acc] = await withPlatform(tx => tx`SELECT hook_id, connection, coexistence, waba_id, two_step_pin_enc FROM whatsapp_accounts WHERE store_id = ${s.storeId}`);
      expect(acc).toMatchObject({ connection: 'facebook', coexistence: true, waba_id: '55500011', two_step_pin_enc: null });
      const sub = fake.subscriptions.find(x => x.wabaId === '55500011');
      expect(sub?.callback).toMatch(new RegExp(`/api/whatsapp/${acc.hook_id}$`));
      expect(sub?.token).toBe(token);
      expect(fake.registered.some(r => r.phoneId === phoneId)).toBe(false);
      const status = await withTenant(s.tenantId, tx => wa.accountStatus(tx, s.storeId));
      expect(status).toMatchObject({ connection: 'facebook', coexistence: true });

      // O dono responde pelo celular: entra no histórico como equipe e o robô fica quieto com esse cliente.
      const from = '5511999993690';
      const hook = acc.hook_id as string;
      const hi = incoming(phoneId, env.META_APP_SECRET, from, { text: 'oi' });
      await wa.handleWebhook(hook, hi.signature, hi.raw);
      await drainWhatsappStore(s.tenantId, s.storeId);
      const answered = fake.sent.filter(m => m.phoneId === phoneId && m.to === from).length;
      expect(answered).toBeGreaterThan(0);
      const e = echo(phoneId, env.META_APP_SECRET, from, 'Oi! Aqui é o João, dono da loja.');
      expect((await wa.handleWebhook(hook, e.signature, e.raw)).result).toBe('ecos:1');
      expect((await wa.handleWebhook(hook, e.signature, e.raw)).result).toBe('ecos:1'); // repetido não duplica
      const [conv] = await withTenant(s.tenantId, tx => wa.listConversations(tx, s.storeId, 50, { query: '', waiting: false }));
      const history = await withTenant(s.tenantId, tx => wa.conversationHistory(tx, s.storeId, conv.id, 1));
      expect(history?.messages.filter(m => m.body === 'Oi! Aqui é o João, dono da loja.')).toEqual([expect.objectContaining({ direction: 'enviada', by_staff: true })]);
      expect(history?.conversation.human_until?.getTime()).toBeGreaterThan(Date.now());
      const again = incoming(phoneId, env.META_APP_SECRET, from, { text: 'beleza, obrigado' });
      await wa.handleWebhook(hook, again.signature, again.raw);
      await drainWhatsappStore(s.tenantId, s.storeId);
      expect(fake.sent.filter(m => m.phoneId === phoneId && m.to === from)).toHaveLength(answered);
      const bad = echo(phoneId, 'chave-errada-chave-errada-chave-e', from, 'x');
      expect((await wa.handleWebhook(hook, bad.signature, bad.raw)).status).toBe(401);

      // Número novo, só no robô: registra na API com PIN guardado criptografado.
      const n = await newOwnerWithStore('wa-facebook-numero-novo', { starterMenu: true });
      const phone2 = `${Date.now()}${++seq}`, token2 = `token-${randomUUID()}`;
      fake.addNumber(phone2, token2);
      fake.signupCodes.set('codigo-numero-novo-456', { token: token2, appId: env.META_APP_ID, appSecret: env.META_APP_SECRET });
      await wa.connectViaFacebook({ tenantId: n.tenantId, userId: n.userId, ip: null }, n.storeId, { code: 'codigo-numero-novo-456', wabaId: '55500022', phoneNumberId: phone2, coexistence: false });
      const reg = fake.registered.find(r => r.phoneId === phone2);
      expect(reg?.pin).toMatch(/^[0-9]{6}$/);
      const [acc2] = await withPlatform(tx => tx`SELECT coexistence, two_step_pin_enc FROM whatsapp_accounts WHERE store_id = ${n.storeId}`);
      expect(acc2.coexistence).toBe(false);
      expect(acc2.two_step_pin_enc).not.toContain(reg!.pin);

      // A Meta falha no meio: o erro fica na tela e reconectar o mesmo número usa o mesmo PIN.
      fake.signupCodes.set('codigo-reconexao-789', { token: token2, appId: env.META_APP_ID, appSecret: env.META_APP_SECRET });
      fake.failNextSubscribe = true;
      await expect(wa.connectViaFacebook({ tenantId: n.tenantId, userId: n.userId, ip: null }, n.storeId, { code: 'codigo-reconexao-789', wabaId: '55500022', phoneNumberId: phone2, coexistence: false })).rejects.toThrow('endereço de aviso');
      expect((await withTenant(n.tenantId, tx => wa.accountStatus(tx, n.storeId))).lastError).toContain('endereço de aviso');
      await wa.connectViaFacebook({ tenantId: n.tenantId, userId: n.userId, ip: null }, n.storeId, { code: 'codigo-reconexao-789', wabaId: '55500022', phoneNumberId: phone2, coexistence: false });
      const pins = fake.registered.filter(r => r.phoneId === phone2).map(r => r.pin);
      expect(pins).toEqual([reg!.pin, reg!.pin]);
      expect((await withTenant(n.tenantId, tx => wa.accountStatus(tx, n.storeId))).lastError).toBeNull();
    } finally {
      for (const k of Object.keys(env)) delete process.env[k];
    }
  });

  it('recupera saída limitada pela Meta com isolamento e sem enviar duas vezes', async () => {
    const s = await shop('wa-outbox');
    const other = await shop('wa-outbox-isolamento');
    const from = '5511999991234';
    const id = 'wamid.outbox.retry';
    fake.nextSendStatus = 429;
    await send(s, from, { text: 'oi' }, { id });
    expect(sentTo(s, from)).toHaveLength(0);
    expect(await withTenant(other.tenantId, tx => tx`SELECT id FROM whatsapp_outbox WHERE store_id = ${s.storeId}`)).toHaveLength(0);
    await withTenant(s.tenantId, tx => tx`UPDATE whatsapp_outbox SET available_at = now()
      WHERE incoming_wamid = ${id} AND state = 'pending'`);
    await Promise.all([drainWhatsappStore(s.tenantId, s.storeId), drainWhatsappStore(s.tenantId, s.storeId)]);
    await send(s, from, { text: 'oi' }, { id });
    expect(sentTo(s, from)).toHaveLength(1);
    const [job] = await withTenant(s.tenantId, tx => tx`SELECT state, attempts, body FROM whatsapp_outbox WHERE incoming_wamid = ${id}`);
    expect(job).toMatchObject({ state: 'sent', attempts: 2, body: '' });
  });

  it('registra falha ambígua sem reenviar automaticamente', async () => {
    const s = await shop('wa-outbox-incerto');
    const from = '5511999995678';
    const id = 'wamid.outbox.unknown';
    fake.nextSendStatus = 500;
    await send(s, from, { text: 'oi' }, { id });
    await drainWhatsappStore(s.tenantId, s.storeId);
    await send(s, from, { text: 'oi' }, { id });
    const [job] = await withTenant(s.tenantId, tx => tx`SELECT state, attempts FROM whatsapp_outbox WHERE incoming_wamid = ${id}`);
    expect(job).toMatchObject({ state: 'unknown', attempts: 1 });
    expect(sentTo(s, from)).toHaveLength(0);
  });

  it('conecta conferindo o número na Meta e recusa token errado ou número de outra loja', async () => {
    const s = await shop('wa-con');
    const st = await withTenant(s.tenantId, tx => wa.accountStatus(tx, s.storeId));
    expect(st).toMatchObject({ connected: true, displayPhone: '+55 11 4000-0000', enabled: true, webhookVerifiedAt: null });
    expect(st.verifyToken).toMatch(/^[\w-]{20,}$/);
    // segredos não ficam em texto puro
    const [row] = await withPlatform(tx => tx`SELECT access_token_enc, app_secret_enc FROM whatsapp_accounts WHERE store_id = ${s.storeId}`);
    expect(row.access_token_enc).not.toContain(s.token);
    expect(row.app_secret_enc).not.toContain(SECRET);
    const other = await newOwnerWithStore('wa-con2');
    await expect(wa.connectAccount({ tenantId: other.tenantId, userId: other.userId }, other.storeId, { phoneNumberId: s.phoneId, token: s.token, appSecret: SECRET }))
      .rejects.toThrow(/já está ligado a outra loja/);
    await expect(wa.connectAccount({ tenantId: other.tenantId, userId: other.userId }, other.storeId, { phoneNumberId: s.phoneId, token: 'token-errado-123456789012', appSecret: SECRET }))
      .rejects.toThrow(/Token do WhatsApp inválido/);
    await expect(wa.connectAccount({ tenantId: other.tenantId, userId: other.userId }, other.storeId, { phoneNumberId: '999999999', token: s.token, appSecret: SECRET }))
      .rejects.toThrow(/Identificação do número não encontrada/);
  });

  it('confirma o endereço só com o token certo', async () => {
    const s = await shop('wa-ver');
    const st = await withTenant(s.tenantId, tx => wa.accountStatus(tx, s.storeId));
    expect(await wa.verifyWebhook(s.hookId, 'subscribe', 'errado', '123')).toBeNull();
    expect(await wa.verifyWebhook(randomUUID(), 'subscribe', st.verifyToken, '123')).toBeNull();
    expect(await wa.verifyWebhook(s.hookId, 'subscribe', st.verifyToken, '98765')).toBe('98765');
    expect((await withTenant(s.tenantId, tx => wa.accountStatus(tx, s.storeId))).webhookVerifiedAt).not.toBeNull();
  });

  it('responde com o menu, recusa assinatura falsa e ignora aviso repetido', async () => {
    const s = await shop('wa-menu');
    const from = '5511912345678';
    const forged = incoming(s.phoneId, 'f'.repeat(32), from, { text: 'oi' });
    expect(await wa.handleWebhook(s.hookId, forged.signature, forged.raw)).toMatchObject({ status: 401 });
    expect(await wa.handleWebhook(s.hookId, null, forged.raw)).toMatchObject({ status: 401 });
    expect(sentTo(s, from)).toHaveLength(0);

    const r = await send(s, from, { text: 'Boa noite' }, { id: 'wamid.repetido.1' });
    expect(r).toEqual({ status: 200, result: 'respondidas:1' });
    const [menu] = sentTo(s, from);
    expect(menu.type).toBe('interactive');
    expect(menu.body).toContain('Loja wa-menu');
    expect(menu.buttons).toEqual(['Ver cardápio', 'Meu pedido', 'Falar com atendente']);
    expect(await send(s, from, { text: 'Boa noite' }, { id: 'wamid.repetido.1' })).toEqual({ status: 200, result: 'respondidas:0' });
    expect(sentTo(s, from)).toHaveLength(1);

    await send(s, from, { button: 'cardapio' });
    expect(sentTo(s, from).at(-1)!.body).toContain(`/loja/${s.slug}`);
    // mensagem antiga (site estava fora do ar) não recebe resposta
    await send(s, from, { text: 'oi' }, { at: new Date(Date.now() - 60 * 60_000) });
    expect(sentTo(s, from)).toHaveLength(2);
    const [conv] = await withTenant(s.tenantId, tx => wa.listConversations(tx, s.storeId));
    expect(conv).toMatchObject({ waId: from, name: 'Ana Cliente' });
  });

  it('"Meu pedido" mostra o último pedido do número', async () => {
    const s = await shop('wa-ped');
    const from = '5511977776666';
    await send(s, from, { button: 'pedido' });
    expect(sentTo(s, from).at(-1)!.body).toMatch(/Não encontrei pedido/);
    const [p] = await withPlatform(tx => tx`SELECT id FROM products WHERE store_id = ${s.storeId} AND name = 'Refrigerante lata 350 ml'`);
    await withTenant(s.tenantId, tx => pos.createCounterSale(tx, s.storeId, s.who, counterSaleSchema.parse({
      idempotencyKey: randomUUID(), expectedTotalCents: 600, items: [{ productId: p.id, options: [], quantity: 1 }],
      customerName: 'Ana', phone: '(11) 97777-6666', payment: 'dinheiro', changeFor: '', notes: '', sendToKitchen: false,
    })));
    await send(s, from, { text: 'cadê meu pedido?' });
    const body = sentTo(s, from).at(-1)!.body;
    expect(body).toMatch(/Seu último pedido: \*#1\* — /);
    expect(body).toMatch(/\/pedido\/[0-9a-f-]{36}\.[\w-]{32}/);
  });

  it('atendente: robô fica quieto, painel avisa e a equipe devolve ao robô', async () => {
    const s = await shop('wa-hum');
    const from = '5511955554444';
    await send(s, from, { button: 'atendente' });
    expect(sentTo(s, from).at(-1)!.body).toMatch(/Avisei a equipe/);
    expect(await withTenant(s.tenantId, tx => wa.waitingHuman(tx, s.storeId))).toBe(1);
    await send(s, from, { text: 'alô?' });
    expect(sentTo(s, from)).toHaveLength(1);
    const [conv] = await withTenant(s.tenantId, tx => wa.listConversations(tx, s.storeId));
    await withTenant(s.tenantId, tx => wa.releaseConversation(tx, s.storeId, s.who, conv.id));
    expect(await withTenant(s.tenantId, tx => wa.waitingHuman(tx, s.storeId))).toBe(0);
    await send(s, from, { text: 'oi' });
    expect(sentTo(s, from)).toHaveLength(2);
  });

  it('robô desligado ou loja não publicada não respondem, mas a mensagem chega em Atendimento', async () => {
    const s = await shop('wa-off');
    await withTenant(s.tenantId, tx => wa.setBotEnabled(tx, s.storeId, s.who, false));
    await send(s, '5511933332222', { text: 'oi' });
    expect(sentTo(s, '5511933332222')).toHaveLength(0);
    // A mensagem não se perde: aparece em Atendimento e a equipe responde pelo painel.
    const [conv] = await withTenant(s.tenantId, tx => wa.listConversations(tx, s.storeId, 50, { query: '', waiting: false }));
    const history = await withTenant(s.tenantId, tx => wa.conversationHistory(tx, s.storeId, conv.id, 1));
    expect(history?.messages.map(m => m.body)).toEqual(['oi']);
    const ref = await withTenant(s.tenantId, tx => wa.staffReply(tx, s.storeId, s.who, conv.id, 'Oi! Já te respondo.'));
    expect(await wa.sendStaffReplyNow(s.tenantId, s.storeId, ref)).toBe('enviada');
    expect(sentTo(s, '5511933332222').map(m => m.body)).toEqual(['Oi! Já te respondo.']);
    const u = await shop('wa-unpub', false);
    await send(u, '5511933332222', { text: 'oi' });
    expect(sentTo(u, '5511933332222')).toHaveLength(0);
  });

  it('LGPD: pedido de exclusão apaga as conversas do número', async () => {
    const s = await shop('wa-lgpd');
    await send(s, '5511944443333', { text: 'oi' });
    expect(await withTenant(s.tenantId, tx => wa.forgetPhone(tx, s.storeId, '11944443333'))).toBe(1);
    expect(await withPlatform(tx => tx`SELECT id FROM whatsapp_messages WHERE store_id = ${s.storeId}`)).toEqual([]);
  });

  it('uma loja não vê nem mexe no WhatsApp da outra', async () => {
    const a = await shop('wa-a');
    const b = await shop('wa-b');
    await send(a, '5511922221111', { text: 'oi' });
    expect(await withTenant(b.tenantId, tx => tx`SELECT id FROM whatsapp_conversations`)).toEqual([]);
    expect(await withTenant(b.tenantId, tx => tx`SELECT id FROM whatsapp_messages`)).toEqual([]);
    expect(await withTenant(b.tenantId, tx => tx`SELECT id FROM whatsapp_accounts WHERE store_id = ${a.storeId}`)).toEqual([]);
    const [conv] = await withTenant(a.tenantId, tx => wa.listConversations(tx, a.storeId));
    await expect(withTenant(b.tenantId, tx => wa.releaseConversation(tx, a.storeId, b.who, conv.id))).rejects.toThrow(/não encontrada/);
    // aviso assinado com a chave certa, mas mandado para o endereço da outra loja: número não bate, nada é respondido
    const m = incoming(a.phoneId, SECRET, '5511922221111', { text: 'oi' });
    expect(await wa.handleWebhook(b.hookId, m.signature, m.raw)).toEqual({ status: 200, result: 'sem_mensagem' });
  });
});

async function onlineOrder(s: Shop) {
  const [o] = await withTenant(s.tenantId, tx => tx`
    INSERT INTO orders (tenant_id,store_id,number,channel,fulfillment,customer_name,customer_phone,
      delivery_area_id,area_name,street,street_number,payment_method,subtotal_cents,total_cents,idempotency_key,request_hash)
    SELECT ${s.tenantId},${s.storeId},1,'online','entrega','Maria Silva','11988887777',id,name,'Rua A','12',
      'dinheiro',2400,2400,gen_random_uuid(),'teste' FROM delivery_areas WHERE store_id=${s.storeId} LIMIT 1 RETURNING id`);
  await withTenant(s.tenantId, tx => tx`UPDATE whatsapp_accounts SET order_alerts=true WHERE store_id=${s.storeId}`);
  return o.id as string;
}

describe('avisos transacionais do pedido', () => {
  const from = '5511988887777';
  it('confere número e loja, mantém ordem e avisa uma vez por etapa inclusive pronto e saiu', async () => {
    const s = await shop('avisos-pizza');
    const other = await shop('avisos-isolamento');
    const id = await onlineOrder(s);
    const command = alertCommand(id, 1);
    await send(s, '5511999997777', { text: command });
    expect((await withPlatform(tx => alertOption(tx, id)))?.active).toBe(false);
    await send(s, from, { text: command }, { id: 'wamid.avisos.1' });
    await send(s, from, { text: command }, { id: 'wamid.avisos.1' });
    expect((await withPlatform(tx => alertOption(tx, id)))?.active).toBe(true);
    expect(await withTenant(other.tenantId, tx => tx`SELECT * FROM whatsapp_order_alerts WHERE order_id=${id}`)).toHaveLength(0);
    const drainTwice = () => Promise.all([drainWhatsappStore(s.tenantId, s.storeId), drainWhatsappStore(s.tenantId, s.storeId)]);
    await withTenant(s.tenantId, tx => orders.changeStatus(tx, s.storeId, s.who, id, 'novo', 'confirmado')); await drainTwice();
    await withTenant(s.tenantId, tx => orders.kitchenStep(tx, s.storeId, s.who, id, 'confirmado')); await drainTwice();
    await withTenant(s.tenantId, tx => orders.kitchenStep(tx, s.storeId, s.who, id, 'em_preparo')); await drainTwice();
    expect(await withTenant(s.tenantId, tx => queueOrderAlert(tx, s.storeId, id, 'pronto'))).toBe(false);
    await withTenant(s.tenantId, tx => orders.changeStatus(tx, s.storeId, s.who, id, 'pronto', 'saiu_entrega')); await drainTwice();
    const out = sentTo(s, from).map(m => m.body);
    expect(out).toHaveLength(5);
    expect(out[0]).toContain('Situação agora: Recebido');
    expect(out[1]).toContain('Maria, a Loja avisos-pizza confirmou seu pedido #1');
    expect(out[2]).toContain('está sendo preparado');
    expect(out[3]).toContain('está pronto e aguardando a saída para entrega');
    expect(out[4]).toContain('saiu para entrega');
    expect(out.join(' ')).not.toContain('pronto para retirada');
    expect(out[4]).toContain('/pedido/');
    await withTenant(s.tenantId, tx => orders.changeStatus(tx, s.storeId, s.who, id, 'saiu_entrega', 'concluido'));
    await send(s, from, { text: 'PARAR AVISOS #1' });
    expect(sentTo(s, from).map(m => m.body).join(' ')).not.toContain('Pedido concluído');
  });

  it('sem autorização não envia e após 24h só permite o modelo habilitado', async () => {
    const s = await shop('avisos-janela');
    const id = await onlineOrder(s);
    await withTenant(s.tenantId, tx => orders.changeStatus(tx, s.storeId, s.who, id, 'novo', 'confirmado'));
    await drainWhatsappStore(s.tenantId, s.storeId);
    expect(sentTo(s, from)).toHaveLength(0);
    await send(s, from, { text: alertCommand(id, 1) });
    await withTenant(s.tenantId, tx => tx`UPDATE whatsapp_conversations SET last_in_at = now()-interval '25 hours' WHERE store_id=${s.storeId}`);
    await withTenant(s.tenantId, tx => orders.kitchenStep(tx, s.storeId, s.who, id, 'confirmado'));
    await drainWhatsappStore(s.tenantId, s.storeId);
    expect(sentTo(s, from)).toHaveLength(1);
    // Marcar a caixa não basta: o modelo só é usado depois que a Meta confirma a aprovação.
    await withTenant(s.tenantId, tx => tx`UPDATE whatsapp_accounts SET order_template=true WHERE store_id=${s.storeId}`);
    await withTenant(s.tenantId, tx => orders.kitchenStep(tx, s.storeId, s.who, id, 'em_preparo'));
    await drainWhatsappStore(s.tenantId, s.storeId);
    expect(sentTo(s, from)).toHaveLength(1);
    await withTenant(s.tenantId, tx => tx`UPDATE whatsapp_accounts SET order_template_status='APPROVED' WHERE store_id=${s.storeId}`);
    await withTenant(s.tenantId, tx => orders.cancelOrder(tx, s.storeId, s.who, id, 'pronto', 'Sem estoque'));
    await drainWhatsappStore(s.tenantId, s.storeId);
    expect(sentTo(s, from).at(-1)?.type).toBe('template');
    expect(sentTo(s, from).at(-1)?.body).toContain('nextmenu_pedido_v1');
  });

  it('fila parada (Meta fora): sai só o aviso da etapa atual, nunca um aviso velho', async () => {
    const s = await shop('avisos-atraso');
    const id = await onlineOrder(s);
    await send(s, from, { text: alertCommand(id, 1) });
    await withTenant(s.tenantId, tx => orders.changeStatus(tx, s.storeId, s.who, id, 'novo', 'confirmado'));
    await withTenant(s.tenantId, tx => orders.kitchenStep(tx, s.storeId, s.who, id, 'confirmado'));
    await drainWhatsappStore(s.tenantId, s.storeId);
    const out = sentTo(s, from).map(m => m.body);
    expect(out.filter(b => b.includes('confirmou seu pedido'))).toHaveLength(0);
    expect(out.at(-1)).toContain('está sendo preparado');
  });

  it('a loja escolhe as etapas: etapa desligada não gera aviso', async () => {
    const s = await shop('avisos-etapas');
    const id = await onlineOrder(s);
    await withTenant(s.tenantId, tx => tx`UPDATE whatsapp_accounts SET alert_events='{saiu_entrega}' WHERE store_id=${s.storeId}`);
    await send(s, from, { text: alertCommand(id, 1) });
    await withTenant(s.tenantId, tx => orders.changeStatus(tx, s.storeId, s.who, id, 'novo', 'confirmado'));
    await drainWhatsappStore(s.tenantId, s.storeId);
    expect(sentTo(s, from)).toHaveLength(1); // só a confirmação da ativação
    expect(await withTenant(s.tenantId, tx => tx`SELECT 1 FROM whatsapp_outbox WHERE order_id=${id}`)).toHaveLength(0);
  });

  it('recibos da Meta: enviado → entregue → lido, sem voltar atrás com aviso atrasado ou repetido', async () => {
    const s = await shop('avisos-recibos');
    const id = await onlineOrder(s);
    await send(s, from, { text: alertCommand(id, 1) });
    await withTenant(s.tenantId, tx => orders.changeStatus(tx, s.storeId, s.who, id, 'novo', 'confirmado'));
    await drainWhatsappStore(s.tenantId, s.storeId);
    const [row] = await withPlatform(tx => tx`SELECT sent_wamid, receipt FROM whatsapp_outbox WHERE order_id=${id}`);
    expect(row.receipt).toBe('sent');
    const hook = async (st: 'delivered' | 'read' | 'failed', sec = SECRET) => {
      const r = receipt(s.phoneId, sec, row.sent_wamid, st);
      return wa.handleWebhook(s.hookId, r.signature, r.raw);
    };
    expect((await hook('read', 'segredo-errado-0123456789abcdef00')).status).toBe(401);
    await hook('read');
    await hook('delivered'); // atrasado
    await hook('failed');
    await hook('read');      // repetido
    const hist = await withTenant(s.tenantId, tx => orderAlertHistory(tx, s.storeId, id));
    expect(hist.map(h => [h.status, h.label])).toEqual([['confirmado', 'Lido']]);
  });

  it('modelo da Meta: a situação vem da API, nunca de uma caixa marcada', async () => {
    const s = await shop('avisos-modelo');
    const token = (await withPlatform(tx => tx`SELECT access_token_enc FROM whatsapp_accounts WHERE store_id=${s.storeId}`))[0].access_token_enc as string;
    const { decrypt } = await import('@/server/crypto');
    const { orderTemplateStatus } = await import('@/server/whatsapp/graph');
    fake.templates.set('waba-teste-1', { token: decrypt(token), data: [{ name: 'nextmenu_pedido_v1', language: 'pt_BR', status: 'REJECTED', rejected_reason: 'INVALID_FORMAT' }] });
    expect(await orderTemplateStatus('waba-teste-1', decrypt(token))).toEqual({ status: 'REJECTED', reason: 'INVALID_FORMAT' });
    fake.templates.set('waba-teste-1', { token: decrypt(token), data: [{ name: 'nextmenu_pedido_v1', language: 'pt_BR', status: 'APPROVED' }] });
    expect((await orderTemplateStatus('waba-teste-1', decrypt(token))).status).toBe('APPROVED');
    fake.templates.set('waba-teste-1', { token: decrypt(token), data: [] });
    expect((await orderTemplateStatus('waba-teste-1', decrypt(token))).status).toBe('NAO_ENCONTRADO');
    await expect(orderTemplateStatus('waba-teste-1', 'token-errado')).rejects.toThrow();
  });
});
