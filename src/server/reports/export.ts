import type { Tx } from '@/server/db';
import { audit } from '@/server/audit';
import { CHANNEL_LABEL, centsCsv, csvLine, listCustomers, SEGMENT_LABEL, type Period } from './service';
import { PAYMENT_LABEL } from '@/lib/order-status';
import { formatPhone } from '@/lib/text';

export interface Exporter { tenantId: string; userId: string; ip: string | null }
const BOM = '﻿';
const when = (d: Date, tz: string) => d.toLocaleString('pt-BR', { timeZone: tz, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** Uma linha por pedido vendido no período. Sem nome nem telefone do cliente (isso é da lista de clientes). */
export async function salesCsv(tx: Tx, who: Exporter, storeId: string, tz: string, period: Period, start: Date, end: Date) {
  const rows = await tx<{ number: number; created_at: Date; channel: keyof typeof CHANNEL_LABEL; fulfillment: string; area_name: string | null; payment_method: keyof typeof PAYMENT_LABEL; subtotal_cents: number; delivery_fee_cents: number; total_cents: number; status: string }[]>`
    SELECT number, created_at, channel, fulfillment, area_name, payment_method, subtotal_cents, delivery_fee_cents, total_cents, status
    FROM orders WHERE store_id = ${storeId} AND NOT is_test AND status NOT IN ('cancelado', 'aguardando_pagamento') AND NOT tab_open
      AND created_at >= ${start} AND created_at < ${end}
    ORDER BY created_at`;
  await audit(tx, { tenantId: who.tenantId, actorUserId: who.userId, action: 'relatorio.exportado', targetType: 'store', targetId: storeId, metadata: { periodo: period, linhas: rows.length }, ip: who.ip });
  const lines = [csvLine(['Pedido', 'Data', 'Canal', 'Tipo', 'Bairro ou zona', 'Pagamento', 'Produtos (R$)', 'Entrega (R$)', 'Total (R$)', 'Situação'])];
  for (const r of rows) lines.push(csvLine([r.number, when(r.created_at, tz), CHANNEL_LABEL[r.channel], r.fulfillment === 'entrega' ? 'Entrega' : 'Retirada', r.area_name, PAYMENT_LABEL[r.payment_method], centsCsv(r.subtotal_cents), centsCsv(r.delivery_fee_cents), centsCsv(r.total_cents), r.status]));
  return BOM + lines.join('\r\n') + '\r\n';
}

/** Lista de clientes com telefone. Dado pessoal: só com `clientes.exportar` e fica registrado (sem os dados). */
export async function customersCsv(tx: Tx, who: Exporter, storeId: string, tz: string, now: Date) {
  const list = await listCustomers(tx, storeId, now);
  await audit(tx, { tenantId: who.tenantId, actorUserId: who.userId, action: 'clientes.exportados', targetType: 'store', targetId: storeId, metadata: { linhas: list.length }, ip: who.ip });
  const lines = [csvLine(['Nome', 'WhatsApp', 'Pedidos', 'Total gasto (R$)', 'Ticket médio (R$)', 'Primeiro pedido', 'Último pedido', 'Último bairro ou zona', 'Grupo'])];
  for (const c of list) lines.push(csvLine([c.name, formatPhone(c.phone), c.orders, centsCsv(c.totalCents), centsCsv(c.averageCents), when(c.firstAt, tz), when(c.lastAt, tz), c.lastArea, SEGMENT_LABEL[c.segment]]));
  return BOM + lines.join('\r\n') + '\r\n';
}
