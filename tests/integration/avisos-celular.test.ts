import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createECDH, randomBytes, randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import webpush from 'web-push';
import { withPlatform, withTenant } from '@/server/db';
import * as wa from '@/server/whatsapp/service';
import * as push from '@/server/push/service';
import { newOwnerWithStore } from '../support/factory';
import { FakeWhatsapp, incoming } from '../support/fake-whatsapp';

process.env.APP_ENCRYPTION_KEY ??= 'chave-de-desenvolvimento-com-mais-de-32-caracteres';
const fake = new FakeWhatsapp();

/** Serviço de aviso falso (faz o papel do Google/Apple): guarda o que chegou e responde 201, ou 410 para aparelho desinstalado. */
const got: { path: string; headers: Record<string, string | string[] | undefined>; size: number }[] = [];
const gone = new Set<string>();
let server: Server, origin = '';
beforeAll(async () => {
  await fake.start(); process.env.WHATSAPP_GRAPH_URL = fake.url;
  server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', c => chunks.push(c)).on('end', () => {
      got.push({ path: req.url ?? '', headers: req.headers, size: Buffer.concat(chunks).length });
      res.writeHead(gone.has(req.url ?? '') ? 410 : 201).end();
    });
  });
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  process.env.PUSH_TEST_ORIGIN = origin;
});
afterAll(() => { fake.stop(); server.close(); });

const device = () => ({ endpoint: `${origin}/aparelho/${randomUUID()}`, keys: { p256dh: createECDH('prime256v1').generateKeys().toString('base64url'), auth: randomBytes(16).toString('base64url') } });
const SECRET = '0123456789abcdef0123456789abcdef';
let seq = 0;
async function shop(label: string) {
  const s = await newOwnerWithStore(label, { starterMenu: true });
  await withPlatform(tx => tx`UPDATE stores SET is_published = true WHERE id = ${s.storeId}`);
  const phoneId = `${Date.now()}${++seq}`, token = `token-${randomUUID()}`;
  fake.addNumber(phoneId, token);
  const who = { tenantId: s.tenantId, userId: s.userId, ip: null };
  await wa.connectAccount(who, s.storeId, { phoneNumberId: phoneId, token, appSecret: SECRET });
  const hookId = (await withPlatform(tx => tx`SELECT hook_id FROM whatsapp_accounts WHERE store_id = ${s.storeId}`))[0].hook_id as string;
  return { ...s, who, phoneId, hookId };
}
const send = (s: Awaited<ReturnType<typeof shop>>, from: string, msg: { text?: string; button?: string }) => {
  const m = incoming(s.phoneId, SECRET, from, msg);
  return wa.handleWebhook(s.hookId, m.signature, m.raw);
};
const hits = (endpoint: string) => got.filter(g => origin + g.path === endpoint);

describe('avisos no celular', () => {
  it('chaves: fixas, válidas e derivadas da chave do servidor quando não há chaves próprias', () => {
    const a = push.vapidKeys({ APP_ENCRYPTION_KEY: 'x'.repeat(40) })!, b = push.vapidKeys({ APP_ENCRYPTION_KEY: 'x'.repeat(40) })!;
    expect(a).toEqual(b);
    expect(push.vapidKeys({ APP_ENCRYPTION_KEY: 'y'.repeat(40) })!.publicKey).not.toBe(a.publicKey);
    expect(Buffer.from(a.publicKey, 'base64url')).toHaveLength(65);
    expect(() => webpush.setVapidDetails('mailto:teste@exemplo.test', a.publicKey, a.privateKey)).not.toThrow();
    expect(push.vapidKeys({ APP_ENCRYPTION_KEY: 'curta' })).toBeNull();
    expect(push.vapidKeys({ WEB_PUSH_PUBLIC_KEY: 'pub', WEB_PUSH_PRIVATE_KEY: 'priv' })).toEqual({ publicKey: 'pub', privateKey: 'priv' });
  });

  it('só aceita endereços dos serviços de aviso dos navegadores', () => {
    const prod = { NODE_ENV: 'production', PUSH_TEST_ORIGIN: origin };
    expect(push.allowedEndpoint('https://fcm.googleapis.com/fcm/send/abc', prod)).toBe(true);
    expect(push.allowedEndpoint('https://web.push.apple.com/QF2x', prod)).toBe(true);
    expect(push.allowedEndpoint('https://updates.push.services.mozilla.com/wpush/v2/x', prod)).toBe(true);
    expect(push.allowedEndpoint('http://fcm.googleapis.com/x', prod)).toBe(false);
    expect(push.allowedEndpoint('https://fcm.googleapis.com:8443/x', prod)).toBe(false);
    expect(push.allowedEndpoint('https://169.254.169.254/latest', prod)).toBe(false);
    expect(push.allowedEndpoint('https://fcm.googleapis.com.evil.test/x', prod)).toBe(false);
    expect(push.allowedEndpoint(`${origin}/x`, prod)).toBe(false); // endereço de teste nunca vale em produção
  });

  it('cliente pede atendente: avisa os aparelhos da equipe da loja, uma vez a cada 90 segundos, e nunca de outra loja', async () => {
    const s = await shop('push-atendente');
    const other = await shop('push-outra-loja');
    const mine = device(), theirs = device();
    await push.saveSubscription(s.tenantId, s.userId, mine, 'teste');
    await push.saveSubscription(other.tenantId, other.userId, theirs, 'teste');
    expect(await push.devicesOf(s.tenantId, s.userId)).toBe(1);
    expect(await withTenant(other.tenantId, tx => tx`SELECT id FROM push_subscriptions WHERE endpoint = ${mine.endpoint}`)).toHaveLength(0);

    await send(s, '5511988887777', { text: 'oi' });
    expect(hits(mine.endpoint)).toHaveLength(0); // o robô respondeu sozinho: sem aviso

    await send(s, '5511988887777', { button: 'atendente' });
    expect(hits(mine.endpoint)).toHaveLength(1);
    const h = hits(mine.endpoint)[0];
    expect(h.headers['content-encoding']).toBe('aes128gcm'); // conteúdo cifrado para o aparelho
    expect(String(h.headers.authorization)).toMatch(/^vapid t=.+, k=.+$/);
    expect(h.headers.urgency).toBe('high');
    expect(hits(theirs.endpoint)).toHaveLength(0);

    await send(s, '5511988887777', { text: 'alguém aí?' });
    expect(hits(mine.endpoint)).toHaveLength(1); // dentro de 90 s: não repete
    await withPlatform(tx => tx`UPDATE whatsapp_conversations SET last_push_at = now() - interval '2 minutes' WHERE store_id = ${s.storeId}`);
    await send(s, '5511988887777', { text: 'olá?' });
    expect(hits(mine.endpoint)).toHaveLength(2);
  });

  it('robô desligado: cada mensagem nova avisa; aparelho desinstalado sai da lista; quem saiu da equipe não recebe', async () => {
    const s = await shop('push-robo-desligado');
    await withTenant(s.tenantId, tx => wa.setBotEnabled(tx, s.storeId, s.who, false));
    const a = device(), b = device();
    await push.saveSubscription(s.tenantId, s.userId, a, null);
    await push.saveSubscription(s.tenantId, s.userId, b, null);
    gone.add(new URL(b.endpoint).pathname);
    await send(s, '5511977776666', { text: 'Vocês entregam no centro?' });
    expect(hits(a.endpoint)).toHaveLength(1);
    expect(hits(b.endpoint)).toHaveLength(1);
    expect(await push.devicesOf(s.tenantId, s.userId)).toBe(1); // o 410 apagou o aparelho b

    await withPlatform(tx => tx`UPDATE tenant_memberships SET status = 'desativado' WHERE tenant_id = ${s.tenantId} AND user_id = ${s.userId}`);
    await withPlatform(tx => tx`UPDATE whatsapp_conversations SET last_push_at = NULL WHERE store_id = ${s.storeId}`);
    await send(s, '5511977776666', { text: 'oi?' });
    expect(hits(a.endpoint)).toHaveLength(1);
  });

  it('aviso de teste vai só para os aparelhos de quem pediu; desligar remove o aparelho', async () => {
    const s = await shop('push-teste');
    const d = device();
    await push.saveSubscription(s.tenantId, s.userId, d, null);
    expect(await push.notifyUser(s.tenantId, s.userId, { title: 'Teste', body: 'ok', url: '/dashboard/atendimento', tag: 'teste' })).toBe(1);
    await push.removeSubscription(s.userId, d.endpoint);
    expect(await push.devicesOf(s.tenantId, s.userId)).toBe(0);
    await expect(push.saveSubscription(s.tenantId, s.userId, { ...d, endpoint: 'https://exemplo.test/x' }, null)).rejects.toThrow(/não é compatível/);
  });

  it('pedido novo avisa os aparelhos da equipe com número e valor', async () => {
    const s = await shop('aviso-pedido-novo');
    const d = device();
    await push.saveSubscription(s.tenantId, s.userId, d, 'teste');
    const before = got.length;
    expect(await push.alertNewOrder(s.tenantId, { number: 7, totalCents: 4590, viaWhatsapp: true })).toBe(1);
    expect(got.slice(before).map(g => g.path)).toEqual([new URL(d.endpoint).pathname]);
  });
});
