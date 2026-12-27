import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { withPlatform, withTenant } from '@/server/db';
import * as wa from '@/server/whatsapp/service';
import { newOwnerWithStore } from '../support/factory';
import { setCourtesy } from '@/server/billing/subscription';
import { FakeWhatsapp, incoming } from '../support/fake-whatsapp';
import { FakeAnthropic } from '../support/fake-anthropic';
import { aiUsageThisMonth } from '@/server/admin/ai-usage';

process.env.APP_ENCRYPTION_KEY ??= 'chave-de-desenvolvimento-com-mais-de-32-caracteres';
const fakeWa = new FakeWhatsapp();
const ai = new FakeAnthropic();
beforeAll(async () => {
  await fakeWa.start(); await ai.start();
  process.env.WHATSAPP_GRAPH_URL = fakeWa.url;
  process.env.ANTHROPIC_BASE_URL = ai.url;
  process.env.ANTHROPIC_API_KEY = 'chave-de-teste-da-anthropic-0000';
  process.env.APP_URL = 'https://cardapio.test';
});
afterAll(async () => {
  delete process.env.ANTHROPIC_API_KEY; delete process.env.ANTHROPIC_BASE_URL; delete process.env.WHATSAPP_AI_DAILY_LIMIT;
  await fakeWa.stop(); await ai.stop();
});
beforeEach(() => { ai.queue = []; delete process.env.WHATSAPP_AI_DAILY_LIMIT; });

const SECRET = '0123456789abcdef0123456789abcdef';
let seq = 0;
async function shop(label: string, aiOn = true) {
  const s = await newOwnerWithStore(label, { starterMenu: true });
  await withPlatform(tx => tx`UPDATE stores SET is_published = true WHERE id = ${s.storeId}`);
  const phoneId = `${Date.now()}${++seq}`;
  const token = `token-${randomUUID()}`;
  fakeWa.addNumber(phoneId, token);
  const who = { tenantId: s.tenantId, userId: s.userId, ip: null };
  await wa.connectAccount(who, s.storeId, { phoneNumberId: phoneId, token, appSecret: SECRET });
  // A IA só responde para loja com plano (aqui, cortesia). Ao conectar, ela já vem ligada.
  await withPlatform(tx => setCourtesy(tx, { userId: s.userId }, s.tenantId, true));
  if (!aiOn) await withTenant(s.tenantId, tx => wa.setAiEnabled(tx, s.storeId, who, false));
  const [row] = await withPlatform(tx => tx`SELECT hook_id, slug FROM whatsapp_accounts a JOIN stores s ON s.id = a.store_id WHERE a.store_id = ${s.storeId}`);
  return { ...s, who, phoneId, hookId: row.hook_id as string, menuUrl: `https://cardapio.test/loja/${row.slug}` };
}
type Shop = Awaited<ReturnType<typeof shop>>;
const send = (s: Shop, from: string, msg: { text?: string; button?: string }) => {
  const m = incoming(s.phoneId, SECRET, from, msg);
  return wa.handleWebhook(s.hookId, m.signature, m.raw);
};
const sentTo = (s: Shop, to: string) => fakeWa.sent.filter(m => m.phoneId === s.phoneId && m.to === to);
const lastAiRequest = () => ai.requests[ai.requests.length - 1].body;

describe('robô do WhatsApp com IA', () => {
  it('mensagens seguidas do cliente viram uma resposta só, lendo todas', async () => {
    const s = await shop('ia-seguidas');
    const from = '5511912340099';
    process.env.WHATSAPP_AI_GROUP_MS = '400';
    try {
      const before = ai.requests.length;
      ai.queue.push({ resposta: 'Oi! Temos pizza de calabresa sim 🍕', acao: 'cardapio' });
      const first = send(s, from, { text: 'oi' });
      await new Promise(r => setTimeout(r, 100));
      const second = send(s, from, { text: 'tem pizza de calabresa?' });
      expect((await first).result).toBe('respondidas:0');
      expect((await second).result).toBe('respondidas:1');
      expect(ai.requests.length - before).toBe(1);
      expect(lastAiRequest().messages).toEqual([{ role: 'user', content: 'oi\ntem pizza de calabresa?' }]);
      expect(sentTo(s, from)).toHaveLength(1);
    } finally {
      process.env.WHATSAPP_AI_GROUP_MS = '0';
    }
  });

  it('a IA já vem ligada ao conectar o número; a loja só religa quando a plataforma tem a chave', async () => {
    const ligada = await shop('ia-ja-ligada');
    expect((await withTenant(ligada.tenantId, tx => wa.accountStatus(tx, ligada.storeId))).aiEnabled).toBe(true);
    const s = await shop('ia-liga', false);
    expect((await withTenant(s.tenantId, tx => wa.accountStatus(tx, s.storeId))).aiEnabled).toBe(false);
    delete process.env.ANTHROPIC_API_KEY;
    await expect(withTenant(s.tenantId, tx => wa.setAiEnabled(tx, s.storeId, s.who, true))).rejects.toThrow(/ainda não foi ativada/);
    process.env.ANTHROPIC_API_KEY = 'chave-de-teste-da-anthropic-0000';
    await withTenant(s.tenantId, tx => wa.setAiEnabled(tx, s.storeId, s.who, true));
    expect((await withTenant(s.tenantId, tx => wa.accountStatus(tx, s.storeId))).aiEnabled).toBe(true);
    const [log] = await withPlatform(tx => tx`SELECT action FROM audit_logs WHERE target_id = ${s.storeId} AND action LIKE 'whatsapp.ia%' ORDER BY created_at DESC LIMIT 1`);
    expect(log.action).toBe('whatsapp.ia_ligada');
  });

  it('com a IA desligada, o robô de botões responde e nada vai para a IA', async () => {
    const s = await shop('ia-off', false);
    const before = ai.requests.length;
    await send(s, '5511900000001', { text: 'tem pizza de calabresa?' });
    expect(ai.requests.length).toBe(before);
    expect(sentTo(s, '5511900000001')[0].buttons).toEqual(['Ver cardápio', 'Meu pedido', 'Falar com atendente']);
  });

  it('responde o que o cliente escreveu, manda o link do cardápio e não envia o telefone para a IA', async () => {
    const s = await shop('ia-conversa');
    const from = '5511912340001';
    ai.queue.push({ resposta: 'Temos sim! 🍕 Faça seu pedido pelo link.', acao: 'cardapio' });
    expect(await send(s, from, { text: 'Oi, vocês têm X-Burguer? Quanto custa?' })).toEqual({ status: 200, result: 'respondidas:1' });
    const body = lastAiRequest();
    const sys = body.system.map(b => b.text).join('\n');
    expect(sys).toContain('Loja ia-conversa');
    expect(sys).toContain(s.menuUrl);
    expect(sys).toMatch(/Cardápio \(resumo\)/);
    expect(JSON.stringify(body)).not.toContain(from);
    expect(JSON.stringify(body)).not.toContain('11912340001');
    expect(body.messages).toEqual([{ role: 'user', content: 'Oi, vocês têm X-Burguer? Quanto custa?' }]);
    expect(body.output_config?.effort).toBe('low');
    expect(body.model).toBe('claude-haiku-5-5');
    expect(body.fallbacks).toBeUndefined();
    // resumo da loja em cache (igual para todos os clientes); o que é do cliente vem depois, fora do cache
    expect((body.system[1] as { cache_control?: unknown }).cache_control).toEqual({ type: 'ephemeral' });
    expect(body.system[2]).toEqual({ type: 'text', text: 'Este cliente ainda não tem pedido nesta loja.' });

    const [reply] = sentTo(s, from);
    expect(reply.body).toContain('Temos sim!');
    expect(reply.body).toContain(s.menuUrl);
    expect(reply.buttons).toHaveLength(3);
    const [msg] = await withTenant(s.tenantId, tx => tx`SELECT by_ai FROM whatsapp_messages WHERE store_id = ${s.storeId} AND direction = 'enviada'`);
    expect(msg.by_ai).toBe(true);
    expect((await withTenant(s.tenantId, tx => wa.accountStatus(tx, s.storeId))).aiToday).toBe(1);
    // custo real gravado (só números): 10 tokens de entrada x US$ 0,10 + 10 de saída x US$ 0,50 por milhão
    const usage = await withTenant(s.tenantId, tx => tx`SELECT kind, units, cost_micro_usd FROM ai_usage WHERE store_id = ${s.storeId}`);
    expect(usage).toEqual([{ kind: 'resposta', units: 20, cost_micro_usd: 6 }]);
    const month = await withPlatform(tx => aiUsageThisMonth(tx));
    expect(month.stores.find(x => x.storeId === s.storeId)).toMatchObject({ respostas: 1, audios: 0, costMicroUsd: 6 });

    // segunda mensagem: a IA lê a conversa anterior
    ai.queue.push({ resposta: 'A entrega no Centro sai por R$ 5,00.', acao: 'responder' });
    await send(s, from, { text: 'e a entrega?' });
    expect(lastAiRequest().messages.map(m => m.role)).toEqual(['user', 'assistant', 'user']);
  });

  it('com um modelo maior configurado, pede a troca automática em caso de recusa', async () => {
    const s = await shop('ia-modelo');
    process.env.WHATSAPP_AI_MODEL = 'claude-opus-5-5';
    try {
      await send(s, '5511912340009', { text: 'oi' });
      expect(lastAiRequest().model).toBe('claude-opus-5-5');
      expect(lastAiRequest().fallbacks).toBe('default');
      expect(ai.requests[ai.requests.length - 1].headers['anthropic-beta']).toContain('server-side-fallback-2026-07-01');
    } finally { delete process.env.WHATSAPP_AI_MODEL; }
  });

  it('botões tocados seguem as regras fixas, sem IA', async () => {
    const s = await shop('ia-botao');
    const before = ai.requests.length;
    await send(s, '5511912340002', { button: 'cardapio' });
    expect(ai.requests.length).toBe(before);
    expect(sentTo(s, '5511912340002')[0].body).toContain(s.menuUrl);
  });

  it('a IA não consegue mandar o cliente para outro site', async () => {
    const s = await shop('ia-link');
    ai.queue.push({ resposta: 'Peça em https://golpe.example/pix agora!', acao: 'responder' });
    await send(s, '5511912340003', { text: 'tem promoção?' });
    const [reply] = sentTo(s, '5511912340003');
    expect(reply.body).not.toContain('golpe.example');
  });

  it('quando a IA chama atendente, o robô fica quieto com esse cliente', async () => {
    const s = await shop('ia-humano');
    const from = '5511912340004';
    ai.queue.push({ resposta: 'Sinto muito pelo problema! Já chamei a equipe.', acao: 'atendente' });
    await send(s, from, { text: 'meu lanche veio frio, quero reclamar' });
    expect(sentTo(s, from)[0].body).toContain('mande *menu*');
    expect(await withTenant(s.tenantId, tx => wa.waitingHuman(tx, s.storeId))).toBe(1);
    const before = ai.requests.length;
    expect(await send(s, from, { text: 'alô?' })).toEqual({ status: 200, result: 'respondidas:0' });
    expect(ai.requests.length).toBe(before);
  });

  it('se a IA falhar ou recusar, o robô de botões responde no lugar', async () => {
    const s = await shop('ia-falha');
    ai.queue.push({ status: 500 }, { status: 500 });
    await send(s, '5511912340005', { text: 'boa noite' });
    expect(sentTo(s, '5511912340005')[0].buttons).toHaveLength(3);
    ai.queue.push({ refusal: true });
    await send(s, '5511912340006', { text: 'boa noite' });
    expect(sentTo(s, '5511912340006')[0].buttons).toHaveLength(3);
    const ai_rows = await withTenant(s.tenantId, tx => tx`SELECT 1 FROM whatsapp_messages WHERE store_id = ${s.storeId} AND by_ai`);
    expect(ai_rows).toHaveLength(0);
  });

  it('respeita o limite diário da loja', async () => {
    const s = await shop('ia-limite');
    process.env.WHATSAPP_AI_DAILY_LIMIT = '0';
    const before = ai.requests.length;
    await send(s, '5511912340007', { text: 'quanto custa a pizza?' });
    expect(ai.requests.length).toBe(before);
    expect(sentTo(s, '5511912340007')).toHaveLength(1);
  });

  it('a IA de uma loja não vê conversa nem cardápio de outra', async () => {
    const a = await shop('ia-loja-a');
    const b = await shop('ia-loja-b');
    const from = '5511912340008';
    ai.queue.push({ resposta: 'Oi da A', acao: 'responder' });
    await send(a, from, { text: 'segredo da loja A' });
    ai.queue.push({ resposta: 'Oi da B', acao: 'responder' });
    await send(b, from, { text: 'oi loja B' });
    const body = JSON.stringify(lastAiRequest());
    expect(body).toContain('Loja ia-loja-b');
    expect(body).not.toContain('segredo da loja A');
    expect(body).not.toContain('Loja ia-loja-a');
  });
});
