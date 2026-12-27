import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { withPlatform, withTenant } from '@/server/db';
import * as wa from '@/server/whatsapp/service';
import { resetTranscriptionCache } from '@/server/whatsapp/transcribe';
import { newOwnerWithStore } from '../support/factory';
import { setCourtesy } from '@/server/billing/subscription';
import { FakeWhatsapp, incoming } from '../support/fake-whatsapp';
import { FakeAnthropic } from '../support/fake-anthropic';
import { FakeGoogleSpeech } from '../support/fake-google-speech';
import { audioCostMicroUsd } from '@/lib/ai-cost';

process.env.APP_ENCRYPTION_KEY ??= 'chave-de-desenvolvimento-com-mais-de-32-caracteres';
const fakeWa = new FakeWhatsapp();
const ai = new FakeAnthropic();
const google = new FakeGoogleSpeech();
const saved = { ...process.env };
beforeAll(async () => {
  await fakeWa.start(); await ai.start(); await google.start();
  Object.assign(process.env, {
    WHATSAPP_GRAPH_URL: fakeWa.url, ANTHROPIC_BASE_URL: ai.url, ANTHROPIC_API_KEY: 'chave-de-teste-da-anthropic-0000',
    APP_URL: 'https://cardapio.test', GCE_METADATA_HOST: google.host, SPEECH_API_URL: google.url,
  });
  delete process.env.GOOGLE_CLOUD_PROJECT; delete process.env.GCLOUD_PROJECT;
});
afterAll(async () => {
  for (const k of ['ANTHROPIC_API_KEY', 'ANTHROPIC_BASE_URL', 'GCE_METADATA_HOST', 'SPEECH_API_URL', 'WHATSAPP_AUDIO_DRIVER', 'WHATSAPP_AI_DAILY_LIMIT'])
    if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k];
  await fakeWa.stop(); await ai.stop(); await google.stop();
});
beforeEach(() => {
  ai.queue = []; process.env.WHATSAPP_AUDIO_DRIVER = 'google'; delete process.env.WHATSAPP_AI_DAILY_LIMIT; resetTranscriptionCache();
});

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
  const [row] = await withPlatform(tx => tx`SELECT hook_id FROM whatsapp_accounts WHERE store_id = ${s.storeId}`);
  return { ...s, who, phoneId, token, hookId: row.hook_id as string };
}
type Shop = Awaited<ReturnType<typeof shop>>;
let media = 0;
/** O cliente manda um áudio. O "áudio" de teste é o próprio texto falado. */
function sendAudio(s: Shop, from: string, spoken: string, opts: { id?: string } = {}) {
  const mediaId = `${Date.now()}${++media}`;
  fakeWa.addAudio(mediaId, s.token, Buffer.from(spoken, 'utf8'));
  const m = incoming(s.phoneId, SECRET, from, { audio: mediaId }, opts);
  return { mediaId, wamid: m.id, run: () => wa.handleWebhook(s.hookId, m.signature, m.raw) };
}
const sentTo = (s: Shop, to: string) => fakeWa.sent.filter(m => m.phoneId === s.phoneId && m.to === to);
const stored = (s: Shop) => withPlatform(tx => tx<{ direction: string; body: string; by_ai: boolean }[]>`
  SELECT direction, body, by_ai FROM whatsapp_messages WHERE store_id = ${s.storeId} ORDER BY created_at, id`);

describe('robô do WhatsApp ouve áudios', () => {
  it('transcreve o áudio, a IA responde como se fosse texto e o histórico mostra que foi áudio', async () => {
    const s = await shop('audio-ok');
    const from = '5511955550001';
    ai.queue.push({ resposta: 'Temos sim! A calabresa média sai por R$ 40,00. 😋', acao: 'cardapio' });
    const before = google.requests.length;
    expect((await sendAudio(s, from, 'oi, vocês têm pizza de calabresa?').run()).status).toBe(200);

    const req = google.requests.slice(before);
    expect(req).toHaveLength(1);
    expect(req[0].path).toBe('/v2/projects/projeto-teste/locations/global/recognizers/_:recognize');
    expect(req[0].body.config.languageCodes).toEqual(['pt-BR']);
    const aiReq = ai.requests[ai.requests.length - 1].body;
    expect(aiReq.messages.at(-1)!.content).toBe('🎤 oi, vocês têm pizza de calabresa?');
    expect(JSON.stringify(aiReq)).not.toContain(from);
    expect(aiReq.system[0].text).toContain('chegaram como áudio');

    const out = sentTo(s, from);
    expect(out).toHaveLength(1);
    expect(out[0].body).toContain('calabresa média');
    const rows = await stored(s);
    expect(rows[0]).toMatchObject({ direction: 'recebida', body: '🎤 oi, vocês têm pizza de calabresa?' });
    expect(rows[1]).toMatchObject({ direction: 'enviada', by_ai: true });
    expect(fakeWa.reads.some(r => r.phoneId === s.phoneId && r.typing)).toBe(true);
    // custo do áudio (segundos cobrados) e da resposta ficam registrados para o administrador
    const usage = await withTenant(s.tenantId, tx => tx<{ kind: string; units: number; cost_micro_usd: number }[]>`
      SELECT kind, units, cost_micro_usd FROM ai_usage WHERE store_id = ${s.storeId} ORDER BY id`);
    expect(usage.map(u => u.kind)).toEqual(['audio', 'resposta']);
    expect(usage[0].units).toBeGreaterThanOrEqual(1);
    expect(usage[0].cost_micro_usd).toBe(audioCostMicroUsd(usage[0].units));
  });

  it('aviso repetido da Meta não transcreve nem responde de novo', async () => {
    const s = await shop('audio-repetido');
    const a = sendAudio(s, '5511955550002', 'qual o horário de hoje?');
    await a.run();
    const g = google.requests.length, sent = sentTo(s, '5511955550002').length;
    await a.run();
    expect(google.requests.length).toBe(g);
    expect(sentTo(s, '5511955550002').length).toBe(sent);
  });

  it('sem a transcrição configurada, pede para escrever (com os botões) e não chama o Google', async () => {
    delete process.env.WHATSAPP_AUDIO_DRIVER;
    const s = await shop('audio-desligado');
    const g = google.requests.length, before = ai.requests.length;
    await sendAudio(s, '5511955550003', 'quero um x-burguer').run();
    expect(google.requests.length).toBe(g);
    expect(ai.requests.length).toBe(before);
    const [msg] = sentTo(s, '5511955550003');
    expect(msg.body).toContain('ainda não consigo ouvir');
    expect(msg.buttons).toEqual(['Ver cardápio', 'Meu pedido', 'Falar com atendente']);
    expect((await stored(s))[0].body).toBe('🎤 (áudio)');
  });

  it('com a IA da loja desligada, o áudio não vai para o Google', async () => {
    const s = await shop('audio-ia-off', false);
    const g = google.requests.length;
    await sendAudio(s, '5511955550004', 'tem entrega no centro?').run();
    expect(google.requests.length).toBe(g);
    expect(sentTo(s, '5511955550004')[0].body).toContain('ainda não consigo ouvir');
  });

  it('se o Google falhar, pede para escrever ou mandar outro áudio', async () => {
    const s = await shop('audio-falha');
    google.nextStatus = 500;
    const before = ai.requests.length;
    await sendAudio(s, '5511955550005', 'vocês aceitam pix?').run();
    expect(ai.requests.length).toBe(before);
    expect(sentTo(s, '5511955550005')[0].body).toContain('não consegui entender');
  });

  it('no limite diário de IA da loja, não transcreve mais', async () => {
    process.env.WHATSAPP_AI_DAILY_LIMIT = '0';
    const s = await shop('audio-limite');
    const g = google.requests.length;
    await sendAudio(s, '5511955550006', 'oi').run();
    expect(google.requests.length).toBe(g);
    expect(sentTo(s, '5511955550006')[0].body).toContain('não consegui entender');
  });

  it('com atendente humano na conversa, guarda a transcrição para a equipe e o robô fica quieto', async () => {
    const s = await shop('audio-humano');
    const from = '5511955550007';
    const [conv] = await withPlatform(tx => tx`
      INSERT INTO whatsapp_conversations (tenant_id, store_id, wa_id, last_in_at, human_until)
      VALUES (${s.tenantId}, ${s.storeId}, ${from}, now(), now() + interval '1 hour') RETURNING id`);
    const before = ai.requests.length;
    await sendAudio(s, from, 'meu pedido veio errado').run();
    expect(ai.requests.length).toBe(before);
    expect(sentTo(s, from)).toHaveLength(0);
    const [row] = await withPlatform(tx => tx`SELECT body FROM whatsapp_messages WHERE conversation_id = ${conv.id}`);
    expect(row.body).toBe('🎤 meu pedido veio errado');
  });

  it('o token da loja só vai para o endereço de mídia da Meta', async () => {
    const { downloadMedia } = await import('@/server/whatsapp/graph');
    const s = await shop('audio-url');
    fakeWa.media.set('999000', { token: s.token, mime: 'audio/ogg', data: Buffer.from('x') });
    // Arquivo grande demais é recusado antes de baixar.
    expect(await downloadMedia('999000', s.token, 0)).toBeNull();
    // Id de mídia com caracteres estranhos nem chega à Meta.
    expect(await downloadMedia('../../outra-rota', s.token, 1000)).toBeNull();
  });
});
