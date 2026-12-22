import { randomInt } from 'node:crypto';
import type { Tx } from '../db';
import { AppError } from '../errors';
import { audit } from '../audit';
import { rateLimit } from '../ratelimit';
import { SLUG_PATTERN } from '@/lib/slug';
import { PRIVACY_DEADLINE_DAYS, type PrivacyInput } from '@/lib/privacy';
import { forgetPhone } from '../whatsapp/service';

/**
 * Pedidos do titular dos dados (LGPD, art. 18): o cliente de uma loja pede para ver ou apagar os
 * dados dele. A plataforma registra e a loja (controladora dos dados dos clientes dela) atende.
 *
 * - O formulário público roda em escopo de plataforma: a loja vem do slug, nunca do navegador.
 * - Apagar = anonimizar os pedidos com aquele telefone (o valor e os itens ficam, para a
 *   contabilidade da loja e para a taxa já cobrada; nome, telefone, endereço e observações saem).
 * - Pedido em andamento bloqueia a exclusão até ser concluído ou cancelado.
 * - A auditoria guarda o protocolo e quantos pedidos mudaram, nunca o telefone.
 */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const newProtocol = () => Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');

export const REMOVED_NAME = 'Cliente removido';
export const REMOVED_PHONE = '0000000000';

export async function submitPrivacyRequest(tx: Tx, slug: string, d: PrivacyInput, ctx: { ip: string | null }) {
  if (!SLUG_PATTERN.test(slug)) throw new AppError('nao_encontrado', 'Loja não encontrada.');
  const [s] = await tx<{ id: string; tenant_id: string }[]>`
    SELECT s.id, s.tenant_id FROM stores s JOIN tenants t ON t.id = s.tenant_id
    WHERE s.slug = ${slug} AND s.is_published AND NOT s.is_demo AND s.deleted_at IS NULL AND t.deleted_at IS NULL`;
  if (!s) throw new AppError('nao_encontrado', 'Loja não encontrada.');
  if (ctx.ip) await rateLimit(tx, `privacidade:ip:${ctx.ip}`, 5, 3600);
  await rateLimit(tx, `privacidade:tel:${s.id}:${d.phone}`, 3, 86400);
  const protocol = newProtocol();
  const [r] = await tx`
    INSERT INTO privacy_requests (tenant_id, store_id, protocol, kind, customer_name, customer_phone, message)
    VALUES (${s.tenant_id}, ${s.id}, ${protocol}, ${d.kind}, ${d.name}, ${d.phone}, ${d.message})
    RETURNING id`;
  await audit(tx, { tenantId: s.tenant_id, action: 'privacidade.solicitada', targetType: 'privacy_request', targetId: r.id, metadata: { protocolo: protocol, tipo: d.kind }, ip: ctx.ip });
  return { protocol };
}

export interface PrivacyRow {
  id: string; protocol: string; kind: 'acesso' | 'exclusao'; customerName: string; customerPhone: string; message: string;
  status: 'pendente' | 'atendido' | 'recusado'; resolution: string | null; ordersAffected: number | null;
  createdAt: Date; resolvedAt: Date | null; resolvedBy: string | null; deadline: Date;
  /** Só nos pendentes: o que a loja tem desse telefone. */
  summary: { orders: number; open: number; first: Date | null; last: Date | null; totalCents: number } | null;
}

/** Pendentes primeiro (mais antigos antes: prazo mais perto), depois os resolvidos recentes. */
export async function listPrivacyRequests(tx: Tx, storeId: string): Promise<PrivacyRow[]> {
  const rows = await tx`
    SELECT r.*, u.full_name AS resolver,
      CASE WHEN r.status = 'pendente' THEN (
        SELECT json_build_object('orders', count(*), 'open', count(*) FILTER (WHERE o.status NOT IN ('concluido', 'cancelado')),
          'first', min(o.created_at), 'last', max(o.created_at), 'total', coalesce(sum(o.total_cents) FILTER (WHERE o.status <> 'cancelado'), 0))
        FROM orders o WHERE o.store_id = r.store_id AND o.customer_phone = r.customer_phone AND NOT o.is_test) END AS summary
    FROM privacy_requests r LEFT JOIN users u ON u.id = r.resolved_by
    WHERE r.store_id = ${storeId}
    ORDER BY (r.status = 'pendente') DESC, CASE WHEN r.status = 'pendente' THEN r.created_at END ASC, r.created_at DESC
    LIMIT 100`;
  return rows.map(r => ({
    id: r.id, protocol: r.protocol, kind: r.kind, customerName: r.customer_name, customerPhone: r.customer_phone, message: r.message,
    status: r.status, resolution: r.resolution, ordersAffected: r.orders_affected, createdAt: r.created_at, resolvedAt: r.resolved_at,
    resolvedBy: r.resolver, deadline: new Date(r.created_at.getTime() + PRIVACY_DEADLINE_DAYS * 86_400_000),
    summary: r.summary ? {
      orders: Number(r.summary.orders), open: Number(r.summary.open), totalCents: Number(r.summary.total),
      first: r.summary.first ? new Date(r.summary.first) : null, last: r.summary.last ? new Date(r.summary.last) : null,
    } : null,
  }));
}

export async function countPendingPrivacy(tx: Tx, storeId: string) {
  const [r] = await tx`SELECT count(*)::int AS n FROM privacy_requests WHERE store_id = ${storeId} AND status = 'pendente'`;
  return r.n as number;
}

interface Who { tenantId: string; userId: string; ip?: string | null }

async function lockPending(tx: Tx, storeId: string, id: string) {
  const [r] = await tx<{ id: string; protocol: string; kind: 'acesso' | 'exclusao'; customer_phone: string; status: string }[]>`
    SELECT id, protocol, kind, customer_phone, status FROM privacy_requests WHERE id = ${id} AND store_id = ${storeId} FOR UPDATE`;
  if (!r) throw new AppError('nao_encontrado', 'Solicitação não encontrada.');
  if (r.status !== 'pendente') throw new AppError('conflito', 'Esta solicitação já foi resolvida.');
  return r;
}

/**
 * Atende a solicitação. Acesso: só registra que a loja enviou os dados ao cliente.
 * Exclusão: anonimiza todos os pedidos finalizados daquele telefone nesta loja e apaga o telefone
 * e o nome da própria solicitação (fica só o protocolo).
 */
export async function resolvePrivacyRequest(tx: Tx, storeId: string, w: Who, id: string, note: string) {
  const r = await lockPending(tx, storeId, id);
  let affected = 0;
  if (r.kind === 'exclusao') {
    const [open] = await tx`SELECT count(*)::int AS n FROM orders WHERE store_id = ${storeId} AND customer_phone = ${r.customer_phone}
      AND NOT is_test AND status NOT IN ('concluido', 'cancelado')`;
    if (open.n > 0) throw new AppError('conflito', 'Esta pessoa tem pedido em andamento. Conclua ou cancele o pedido antes de apagar os dados.');
    const orders = await tx<{ id: string }[]>`
      UPDATE orders SET customer_name = ${REMOVED_NAME}, customer_phone = ${REMOVED_PHONE},
        street = CASE WHEN fulfillment = 'entrega' THEN 'removido' END,
        street_number = CASE WHEN fulfillment = 'entrega' THEN '-' END,
        complement = NULL, reference = NULL, customer_lat = NULL, customer_lng = NULL, notes = ''
      WHERE store_id = ${storeId} AND customer_phone = ${r.customer_phone} AND NOT is_test
      RETURNING id`;
    affected = orders.length;
    if (affected) await tx`UPDATE order_items SET notes = '' WHERE store_id = ${storeId} AND order_id = ANY(${orders.map(o => o.id)}::uuid[])`;
    // O comentário da avaliação é texto livre do cliente: some junto. A nota fica (sem dado pessoal).
    if (affected) await tx`UPDATE order_reviews SET comment = '' WHERE store_id = ${storeId} AND order_id = ANY(${orders.map(o => o.id)}::uuid[])`;
    await forgetPhone(tx, storeId, r.customer_phone);
    await tx`DELETE FROM marketing_preferences WHERE store_id = ${storeId} AND phone = ${r.customer_phone}`;
    await tx`UPDATE privacy_requests SET customer_name = ${REMOVED_NAME}, customer_phone = ${REMOVED_PHONE}, message = '' WHERE id = ${id}`;
  }
  await tx`UPDATE privacy_requests SET status = 'atendido', resolution = ${note || null}, orders_affected = ${r.kind === 'exclusao' ? affected : null},
    resolved_by = ${w.userId}, resolved_at = now() WHERE id = ${id} AND store_id = ${storeId}`;
  await audit(tx, { tenantId: w.tenantId, actorUserId: w.userId, action: r.kind === 'exclusao' ? 'privacidade.dados_apagados' : 'privacidade.acesso_atendido',
    targetType: 'privacy_request', targetId: id, metadata: { protocolo: r.protocol, pedidos: affected }, ip: w.ip });
  return { kind: r.kind, affected };
}

/** Recusa com motivo (ex.: não foi possível confirmar que a pessoa é dona do telefone). */
export async function refusePrivacyRequest(tx: Tx, storeId: string, w: Who, id: string, reason: string) {
  if (reason.trim().length < 5) throw new AppError('invalido', 'Explique o motivo da recusa.');
  const r = await lockPending(tx, storeId, id);
  await tx`UPDATE privacy_requests SET status = 'recusado', resolution = ${reason.trim()}, resolved_by = ${w.userId}, resolved_at = now()
    WHERE id = ${id} AND store_id = ${storeId}`;
  await audit(tx, { tenantId: w.tenantId, actorUserId: w.userId, action: 'privacidade.recusada', targetType: 'privacy_request', targetId: id, metadata: { protocolo: r.protocol }, ip: w.ip });
}

/** Para o superadministrador: quantas solicitações estão pendentes e quantas passaram do prazo. */
export async function privacyOverview(tx: Tx) {
  const [r] = await tx`
    SELECT count(*) FILTER (WHERE status = 'pendente')::int AS pendentes,
           count(*) FILTER (WHERE status = 'pendente' AND created_at < now() - make_interval(days => ${PRIVACY_DEADLINE_DAYS}))::int AS atrasadas
    FROM privacy_requests`;
  return { pending: r.pendentes as number, late: r.atrasadas as number };
}
