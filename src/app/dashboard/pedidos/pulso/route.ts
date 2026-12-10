import { NextResponse } from 'next/server';
import { withTenant } from '@/server/db';
import { can } from '@/server/authz/access';
import { requireTenant } from '@/server/auth/next';
import { currentStore } from '@/server/menu/service';
import { pulse } from '@/server/orders/admin';
import { sweepExpired } from '@/server/payments/pix';

export const dynamic = 'force-dynamic';

/** Consultado pelo painel a cada poucos segundos para tocar o aviso de pedido novo. */
export async function GET() {
  const { access } = await requireTenant();
  if (!can(access, 'pedidos.visualizar')) return NextResponse.json({ error: 'proibido' }, { status: 403 });
  const store = await withTenant(access.tenantId, tx => currentStore(tx));
  // Encerra Pix online vencidos (30 min sem pagar) desta loja: confere no Asaas e cancela o pedido.
  await sweepExpired(store.id).catch(() => {});
  const data = await withTenant(access.tenantId, tx => pulse(tx, store.id, new Date()));
  return NextResponse.json(data, { headers: { 'Cache-Control': 'no-store' } });
}
