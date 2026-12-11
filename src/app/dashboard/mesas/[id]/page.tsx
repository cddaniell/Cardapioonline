import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { ArrowLeft } from 'lucide-react';
import { Card, EmptyState, PageHeader } from '@/components/ui/card';
import { requireTenant } from '@/server/auth/next';
import { can } from '@/server/authz/access';
import { withTenant } from '@/server/db';
import { storeForOrders } from '@/server/orders/admin';
import { loadTab, tablesEnabled } from '@/server/pos/service';
import { loadStoreForStaff } from '@/server/storefront/service';
import { formatCents } from '@/lib/money';
import { AddToTab, CancelTabForm, CloseTabForm, RemoveItem } from '../ui';

export const metadata: Metadata = { title: 'Comanda' };
export const dynamic = 'force-dynamic';

export default async function TabPage({ params }: { params: Promise<{ id: string }> }) {
  const { access } = await requireTenant();
  if (!can(access, 'mesas.operar')) return <><PageHeader title="Comanda" /><EmptyState title="Seu papel não permite usar as mesas." /></>;
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const data = await withTenant(access.tenantId, async tx => {
    const s = await storeForOrders(tx);
    const tab = await loadTab(tx, s.id, id.data);
    return tab && { tab, on: await tablesEnabled(tx, s.id), menu: await loadStoreForStaff(tx, s.id) };
  });
  if (!data) notFound();
  const { tab, on, menu } = data;

  return (
    <>
      <Link href="/dashboard/mesas" className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-brand-700 underline"><ArrowLeft className="size-4" aria-hidden />Mesas</Link>
      <PageHeader title={`${tab.tableName} · comanda #${tab.number}`} description={tab.label} />
      {!tab.open && <p className="mb-4 rounded-lg bg-stone-100 px-4 py-3 font-medium dark:bg-stone-800">Esta comanda já foi {tab.status === 'cancelado' ? 'cancelada' : 'fechada'}.</p>}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-6">
          {tab.open && on && menu && <Card><h2 className="mb-3 text-lg font-semibold">Lançar pedido</h2><AddToTab store={menu} orderId={tab.id} /></Card>}
          {tab.open && !on && <p className="rounded-lg bg-amber-50 px-4 py-3 text-amber-900">Mesas e comandas estão desligadas: dá para fechar ou cancelar esta comanda, mas não lançar itens.</p>}
        </div>
        <aside className="space-y-4">
          <Card className="space-y-2">
            <h2 className="text-lg font-semibold">Consumo</h2>
            {tab.items.length === 0 ? <p className="text-sm text-stone-600">Nada lançado ainda.</p> : (
              <ul className="divide-y divide-stone-200 dark:divide-stone-800" data-testid="consumo">
                {tab.items.map(i => (
                  <li key={i.id} className="flex items-center gap-2 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{i.quantity}x {i.name}{i.sizeName ? ` (${i.sizeName})` : ''}</p>
                      {i.options && <p className="text-sm text-stone-600">+ {i.options}</p>}
                      {i.notes && <p className="text-sm text-stone-600">Obs.: {i.notes}</p>}
                    </div>
                    <span className="font-semibold">{formatCents(i.lineTotalCents)}</span>
                    {tab.open && <RemoveItem orderId={tab.id} itemId={i.id} name={i.name} />}
                  </li>
                ))}
              </ul>
            )}
            <p className="flex justify-between border-t border-stone-200 pt-2 text-xl font-bold dark:border-stone-800"><span>Total</span><span data-testid="total-comanda">{formatCents(tab.totalCents)}</span></p>
          </Card>
          {tab.open && <Card className="space-y-3"><h2 className="text-lg font-semibold">Fechar a conta</h2><CloseTabForm orderId={tab.id} totalCents={tab.totalCents} /></Card>}
          {tab.open && can(access, 'pedidos.cancelar') && <CancelTabForm orderId={tab.id} />}
        </aside>
      </div>
    </>
  );
}
