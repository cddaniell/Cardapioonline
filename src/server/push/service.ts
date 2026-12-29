import 'server-only';
import { createECDH, hkdfSync } from 'node:crypto';
import webpush from 'web-push';
import { withPlatform, withTenant } from '../db';
import { AppError } from '../errors';
import { appUrl } from '../mailer';

type Env = Record<string, string | undefined>;
const b64url = (b: Buffer) => b.toString('base64url');
// Ordem da curva P-256: a chave privada precisa ficar entre 1 e n-1.
const P256_N = BigInt('0xFFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551');

/**
 * Chaves VAPID dos avisos. Com WEB_PUSH_PUBLIC_KEY e WEB_PUSH_PRIVATE_KEY no servidor, usa elas.
 * Sem elas, deriva um par fixo da APP_ENCRYPTION_KEY (HKDF, rótulo próprio): funciona sem configurar nada.
 * Trocar a APP_ENCRYPTION_KEY troca as chaves, e cada aparelho precisa ativar os avisos de novo.
 */
export function vapidKeys(env: Env = process.env): { publicKey: string; privateKey: string } | null {
  const pub = env.WEB_PUSH_PUBLIC_KEY?.trim(), priv = env.WEB_PUSH_PRIVATE_KEY?.trim();
  if (pub && priv) return { publicKey: pub, privateKey: priv };
  const master = env.APP_ENCRYPTION_KEY ?? '';
  if (master.length < 32) return null;
  for (let i = 0; i < 8; i++) {
    const d = Buffer.from(hkdfSync('sha256', master, 'nextmenu-avisos', `vapid-p256-${i}`, 32));
    const n = BigInt('0x' + d.toString('hex'));
    if (n === BigInt(0) || n >= P256_N) continue;
    const ecdh = createECDH('prime256v1');
    ecdh.setPrivateKey(d);
    return { publicKey: b64url(ecdh.getPublicKey()), privateKey: b64url(d) };
  }
  return null;
}
export const pushConfigured = (env: Env = process.env) => vapidKeys(env) !== null;

/** Só os serviços de aviso dos navegadores (evita o servidor ser usado para chamar endereços internos). */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^([a-z0-9-]+\.)*push\.apple\.com$/, /^([a-z0-9-]+\.)*notify\.windows\.com$/];
export function allowedEndpoint(raw: string, env: Env = process.env): boolean {
  let u: URL;
  try { u = new URL(raw); } catch { return false; }
  const test = env.NODE_ENV !== 'production' || env.PUSH_TEST_ORIGIN_FORCE === '1' ? env.PUSH_TEST_ORIGIN : undefined;
  if (test && u.origin === test) return true;
  return u.protocol === 'https:' && !u.port && PUSH_HOSTS.some(h => h.test(u.hostname));
}

export interface PushInput { endpoint: string; keys: { p256dh: string; auth: string } }
export interface PushMessage { title: string; body: string; url: string; tag: string }

/** Guarda o aparelho. O mesmo aparelho (endpoint) passa para quem ativou por último. */
export async function saveSubscription(tenantId: string, userId: string, s: PushInput, userAgent: string | null) {
  if (!pushConfigured()) throw new AppError('recurso_indisponivel', 'Os avisos ainda não estão disponíveis.');
  if (!allowedEndpoint(s.endpoint)) throw new AppError('invalido', 'Este navegador não é compatível com os avisos.');
  await withPlatform(tx => tx`
    INSERT INTO push_subscriptions (tenant_id, user_id, endpoint, p256dh, auth, user_agent)
    VALUES (${tenantId}, ${userId}, ${s.endpoint}, ${s.keys.p256dh}, ${s.keys.auth}, ${userAgent?.slice(0, 300) ?? null})
    ON CONFLICT (endpoint) DO UPDATE SET tenant_id = EXCLUDED.tenant_id, user_id = EXCLUDED.user_id,
      p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, user_agent = EXCLUDED.user_agent, created_at = now()`);
}

export async function removeSubscription(userId: string, endpoint: string) {
  await withPlatform(tx => tx`DELETE FROM push_subscriptions WHERE endpoint = ${endpoint} AND user_id = ${userId}`);
}

/** Quantos aparelhos desta pessoa recebem os avisos desta loja. */
export async function devicesOf(tenantId: string, userId: string): Promise<number> {
  const [r] = await withTenant(tenantId, tx => tx`SELECT count(*)::int AS n FROM push_subscriptions WHERE user_id = ${userId}`);
  return r.n;
}

type Row = { id: string; endpoint: string; p256dh: string; auth: string };

async function deliver(rows: Row[], msg: PushMessage): Promise<number> {
  const keys = vapidKeys();
  if (!keys || !rows.length) return 0;
  const base = appUrl();
  const subject = base.startsWith('https://') ? base : 'mailto:avisos@nextmenu.invalid';
  const payload = JSON.stringify({ title: msg.title.slice(0, 80), body: msg.body.slice(0, 160), url: msg.url, tag: msg.tag });
  let sent = 0;
  await Promise.all(rows.map(async r => {
    try {
      const req = webpush.generateRequestDetails({ endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } }, payload,
        { vapidDetails: { subject, publicKey: keys.publicKey, privateKey: keys.privateKey }, TTL: 600, urgency: 'high', topic: msg.tag.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32) || undefined });
      const res = await fetch(req.endpoint, { method: req.method, headers: req.headers as Record<string, string>, body: req.body as unknown as BodyInit, signal: AbortSignal.timeout(5000) });
      if (res.status === 404 || res.status === 410) await withPlatform(tx => tx`DELETE FROM push_subscriptions WHERE id = ${r.id}`);
      else if (res.ok) { sent++; await withPlatform(tx => tx`UPDATE push_subscriptions SET last_ok_at = now() WHERE id = ${r.id}`); }
    } catch { /* aparelho fora do ar ou chave inválida: tenta de novo no próximo aviso */ }
  }));
  return sent;
}

/** Avisa todos os aparelhos da equipe ativa da loja. Nunca lança erro (aviso não pode travar o robô). */
export async function notifyTenant(tenantId: string, msg: PushMessage): Promise<number> {
  try {
    if (!pushConfigured()) return 0;
    const rows = await withTenant(tenantId, tx => tx<Row[]>`
      SELECT p.id, p.endpoint, p.p256dh, p.auth FROM push_subscriptions p
      JOIN tenant_memberships m ON m.tenant_id = p.tenant_id AND m.user_id = p.user_id AND m.status = 'ativo'
      JOIN users u ON u.id = p.user_id AND u.status = 'ativo'
      WHERE p.tenant_id = ${tenantId}`);
    return await deliver(rows, msg);
  } catch { return 0; }
}

/** Aviso de teste só para os aparelhos de quem tocou no botão. */
export async function notifyUser(tenantId: string, userId: string, msg: PushMessage): Promise<number> {
  const rows = await withTenant(tenantId, tx => tx<Row[]>`SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ${userId}`);
  return deliver(rows, msg);
}

/**
 * Pedido novo para a loja aceitar: avisa os celulares e computadores da equipe que ligaram os avisos,
 * mesmo com o painel fechado. Nunca derruba quem chamou (falha só fica registrada).
 */
export async function alertNewOrder(tenantId: string, o: { number: number; totalCents: number; viaWhatsapp?: boolean }) {
  const total = (o.totalCents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  return notifyTenant(tenantId, {
    title: `🔔 Pedido novo #${o.number}`,
    body: `${total}${o.viaWhatsapp ? ' · pelo WhatsApp' : ''}. Toque para aceitar.`,
    url: '/dashboard/pedidos', tag: `pedido-${o.number}`,
  }).catch(() => 0);
}
