import { NextResponse } from 'next/server';
import { withTenant } from '@/server/db';
import { can } from '@/server/authz/access';
import { requireTenant } from '@/server/auth/next';
import { currentStore } from '@/server/menu/service';
import { pulse } from '@/server/orders/admin';
import { sweepExpired } from '@/server/payments/pix';
import { drainWhatsappStore } from '@/server/whatsapp/outbox';

export const dynamic = 'force-dynamic';

/** Limpeza de Pix vencido no máximo uma vez por minuto por loja (o painel pergunta a cada 15 s, em várias telas). */
const SWEEP_EVERY_MS = 60_000;
const lastSweep = new Map<string, number>();

/** Consultado pelo painel a cada poucos segundos para tocar o aviso de pedido novo. */
export async function GET() {
  const { access } = await requireTenant();
  if (!can(access, 'pedidos.visualizar')) return NextResponse.json({ error: 'proibido' }, { status: 403 });
  // Loja e resumo numa transação só: menos idas ao banco a cada consulta do painel.
  const { storeId, data } = await withTenant(access.tenantId, async tx => {
    const store = await currentStore(tx);
    return { storeId: store.id, data: await pulse(tx, store.id, new Date()) };
  });
  // Encerra Pix online vencidos (30 min sem pagar) desta loja: confere no Asaas e cancela o pedido.
  // Roda depois do resumo; o pedido cancelado aparece na consulta seguinte.
  const now = Date.now();
  if (now - (lastSweep.get(storeId) ?? 0) >= SWEEP_EVERY_MS) {
    lastSweep.set(storeId, now);
    if (lastSweep.size > 5000) lastSweep.clear();
    await sweepExpired(storeId).catch(() => {});
    // Rede de segurança dos avisos do WhatsApp: com o painel aberto, mensagens pendentes desta loja saem
    // mesmo sem a tarefa agendada (a fila trava cada mensagem, então não duplica com outro processo).
    await drainWhatsappStore(access.tenantId, storeId).catch(() => {});
  }
  return NextResponse.json(data, { headers: { 'Cache-Control': 'no-store' } });
}
