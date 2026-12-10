import 'server-only';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Link de acompanhamento do pedido: /pedido/<id>.<assinatura>.
 * A assinatura (HMAC com APP_ENCRYPTION_KEY) impede adivinhar ou trocar o id de outro pedido.
 * Não é guardada no banco: é recalculada, então o mesmo pedido sempre tem o mesmo link.
 */
function key() {
  const raw = process.env.APP_ENCRYPTION_KEY;
  if (!raw || raw.length < 32) throw new Error('APP_ENCRYPTION_KEY ausente ou curta (mínimo 32 caracteres).');
  return createHash('sha256').update(`pedido:${raw}`).digest();
}
const sign = (orderId: string) => createHmac('sha256', key()).update(orderId).digest('base64url').slice(0, 32);

export const trackingToken = (orderId: string) => `${orderId}.${sign(orderId)}`;

/** Devolve o id do pedido se o link for válido; senão, null. */
export function verifyTrackingToken(token: string): string | null {
  const m = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.([A-Za-z0-9_-]{32})$/.exec(token);
  if (!m) return null;
  const a = Buffer.from(sign(m[1])), b = Buffer.from(m[2]);
  return a.length === b.length && timingSafeEqual(a, b) ? m[1] : null;
}
