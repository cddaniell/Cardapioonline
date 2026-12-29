import 'server-only';
import { createHash } from 'node:crypto';
import { ORDER_STATUS, type OrderStatus } from '@/lib/order-status';
import { alertText } from '@/lib/order-alert-text';
import { phonesFromWaId } from '@/lib/whatsapp-bot';
import { hasFeature, loadEntitlements } from '../authz/entitlements';
import type { Tx } from '../db';
import { appUrl } from '../mailer';
import { trackingToken } from '../orders/token';

// Código específico do pedido, sem incluir o link privado no comando.
export function alertCommand(id: string, number: number) {
  const code = createHash('sha256').update('avisos:' + trackingToken(id)).digest('hex').slice(0, 16);
  return `AVISOS #${number} ${code}`;
}

/** Só chamar depois de validar o link de acompanhamento. */
export async function alertOption(tx: Tx, id: string) {
  const [row] = await tx`
    SELECT a.display_phone, o.number, o.tenant_id, b.opted_at, b.stopped_at
    FROM orders o JOIN whatsapp_accounts a ON a.store_id = o.store_id
    LEFT JOIN whatsapp_order_alerts b ON b.order_id = o.id AND b.account_id = a.id AND b.phone_number_id = a.phone_number_id
    WHERE o.id = ${id} AND o.channel = 'online' AND NOT o.is_test AND a.order_alerts
      AND a.enabled AND a.webhook_verified_at IS NOT NULL`;
  if (!row || !hasFeature(await loadEntitlements(tx, row.tenant_id), 'whatsapp_api')) return null;
  const active = !!row.opted_at && !row.stopped_at;
  return { active, destination: row.display_phone as string, command: active ? `PARAR AVISOS #${row.number}` : alertCommand(id, row.number) };
}

export async function stopAlerts(tx: Tx, store: string, conversation: string, number?: string) {
  await tx`UPDATE whatsapp_order_alerts b SET stopped_at = now() FROM orders o
    WHERE b.store_id = ${store} AND b.conversation_id = ${conversation} AND b.stopped_at IS NULL
      AND o.id = b.order_id AND o.store_id = b.store_id AND (${number ?? null}::text IS NULL OR o.number::text = ${number ?? null})`;
  await tx`UPDATE whatsapp_outbox j SET state = 'failed', body = '' FROM whatsapp_order_alerts b
    WHERE j.order_id = b.order_id AND j.store_id = ${store} AND j.conversation_id = ${conversation}
      AND b.stopped_at IS NOT NULL AND j.state = 'pending'`;
}

/** Comando vindo de webhook assinado e deduplicado. */
export async function processAlertCommand(tx: Tx, store: string, phoneId: string, conversation: string, from: string, text: string) {
  const stop = /^PARAR AVISOS(?: #([0-9]{1,10}))?$/i.exec(text.trim());
  if (stop) {
    await stopAlerts(tx, store, conversation, stop[1]);
    return 'Avisos de pedido desativados.';
  }
  const match = /^AVISOS #([0-9]{1,10}) ([a-f0-9]{16})$/i.exec(text.trim());
  if (!match) return null;
  const [o] = await tx`SELECT o.id, o.tenant_id, o.number, o.status, a.id AS account_id
    FROM orders o JOIN whatsapp_accounts a ON a.store_id = o.store_id
    WHERE o.store_id = ${store} AND o.number = ${Number(match[1])}::bigint
      AND o.channel = 'online' AND NOT o.is_test AND o.status NOT IN ('concluido','cancelado','aguardando_pagamento')
      AND o.customer_phone = ANY(${phonesFromWaId(from)}::text[])
      AND a.enabled AND a.order_alerts AND a.phone_number_id = ${phoneId} AND a.webhook_verified_at IS NOT NULL
    FOR UPDATE OF o`;
  if (!o || alertCommand(o.id, o.number).toLowerCase() !== text.trim().toLowerCase()
      || !hasFeature(await loadEntitlements(tx, o.tenant_id), 'whatsapp_api')) {
    return 'Não foi possível ativar. Use o mesmo WhatsApp do pedido e tente pelo link de acompanhamento.';
  }
  await tx`INSERT INTO whatsapp_order_alerts (tenant_id, store_id, order_id, account_id, phone_number_id, conversation_id)
    VALUES (${o.tenant_id}, ${store}, ${o.id}, ${o.account_id}, ${phoneId}, ${conversation})
    ON CONFLICT (order_id) DO UPDATE SET stopped_at = NULL, opted_at = now(), conversation_id = EXCLUDED.conversation_id,
      phone_number_id = EXCLUDED.phone_number_id, account_id = EXCLUDED.account_id`;
  return `Avisos do pedido #${o.number} ativados ✅\nSituação agora: ${ORDER_STATUS[o.status as OrderStatus] ?? o.status}.\nVamos avisar aqui a cada etapa. Para parar, envie PARAR AVISOS #${o.number}.`;
}

export async function queueOrderAlert(tx: Tx, store: string, id: string, status: OrderStatus) {
  // A mesma transação grava a etapa e a intenção de envio. Nenhuma chamada à Meta aqui.
  const rows = await tx`INSERT INTO whatsapp_outbox
    (tenant_id,store_id,conversation_id,phone_number_id,incoming_wamid,position,kind,body,order_id,order_status,created_at,available_at)
    SELECT b.tenant_id,b.store_id,b.conversation_id,b.phone_number_id,${'status:' + id + ':' + status},0,'text','',b.order_id,${status},
      clock_timestamp(), clock_timestamp()
    FROM whatsapp_order_alerts b JOIN whatsapp_accounts a ON a.id = b.account_id AND a.store_id = b.store_id
    JOIN orders o ON o.id = b.order_id AND o.store_id = b.store_id
    WHERE b.store_id = ${store} AND b.order_id = ${id} AND b.stopped_at IS NULL AND a.order_alerts AND a.enabled
      AND a.phone_number_id = b.phone_number_id AND a.webhook_verified_at IS NOT NULL
      AND NOT o.is_test AND o.channel = 'online' AND o.status = ${status} AND ${status} = ANY(a.alert_events)
    ON CONFLICT DO NOTHING RETURNING id`;
  return rows.length > 0;
}

/** Revalida destinatário, consentimento, loja, plano e janela na retirada da fila. */
export async function prepareAlert(tx: Tx, tenant: string, store: string, id: string, status: OrderStatus, conversation: string, phoneId: string, waId: string) {
  const [r] = await tx`SELECT o.customer_name, o.number, o.fulfillment, o.cancel_reason, s.name,
      (a.order_template AND a.order_template_status = 'APPROVED') AS order_template,
      c.last_in_at > now() - interval '24 hours' AS within_window
    FROM whatsapp_order_alerts b JOIN orders o ON o.id = b.order_id AND o.store_id = b.store_id
    JOIN stores s ON s.id = o.store_id AND s.deleted_at IS NULL
    JOIN whatsapp_accounts a ON a.id = b.account_id AND a.store_id = b.store_id AND a.phone_number_id = b.phone_number_id
    JOIN whatsapp_conversations c ON c.id = b.conversation_id AND c.store_id = b.store_id
    WHERE b.store_id = ${store} AND b.order_id = ${id} AND b.stopped_at IS NULL AND b.conversation_id = ${conversation}
      AND a.enabled AND a.order_alerts AND a.phone_number_id = ${phoneId} AND a.webhook_verified_at IS NOT NULL
      AND NOT o.is_test AND o.channel = 'online' AND o.customer_phone = ANY(${phonesFromWaId(waId)}::text[])
      AND o.status = ${status}`; // pedido já avançou: aviso velho não sai (evita "confirmado" depois de "pronto")
  if (!r || (!r.within_window && !r.order_template) || !hasFeature(await loadEntitlements(tx, tenant), 'whatsapp_api')) return null;
  const url = `${appUrl()}/pedido/${trackingToken(id)}`;
  const customerName = r.customer_name.trim().split(/\s+/)[0] || 'cliente';
  const storeName = r.name.replace(/\s+/g, ' ').trim();
  const body = alertText(status, { firstName: customerName, storeName, number: r.number, fulfillment: r.fulfillment, trackUrl: url, cancelReason: r.cancel_reason });
  if (!body) return null;
  return { body, template: r.within_window ? null : [customerName, String(r.number), storeName, ORDER_STATUS[status], url] };
}

export interface AlertHistoryRow { at: Date; status: OrderStatus; label: string; attempts: number; receiptAt: Date | null }

/** Histórico dos avisos de um pedido, para o detalhe no painel. Sem texto da mensagem nem telefone. */
export async function orderAlertHistory(tx: Tx, storeId: string, orderId: string): Promise<AlertHistoryRow[]> {
  const rows = await tx`SELECT created_at, order_status, state, receipt, receipt_at, attempts FROM whatsapp_outbox
    WHERE store_id = ${storeId} AND order_id = ${orderId} ORDER BY created_at, id LIMIT 50`;
  return rows.map(r => ({
    at: r.created_at, status: r.order_status, attempts: r.attempts, receiptAt: r.receipt_at,
    label: r.receipt === 'read' ? 'Lido' : r.receipt === 'delivered' ? 'Entregue' : r.receipt === 'failed' ? 'Falhou na Meta'
      : r.state === 'sent' ? 'Enviado' : r.state === 'pending' ? 'Aguardando' : r.state === 'sending' ? 'Processando'
      : r.state === 'unknown' ? 'Resultado desconhecido' : 'Não enviado',
  }));
}
