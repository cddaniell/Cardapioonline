import type { Metadata } from 'next';
import { PageHeader } from '@/components/ui/card';
import { withPlatform } from '@/server/db';
import { clientIp, requirePlatformAdmin } from '@/server/auth/next';
import { auditDataView, listAllOrders } from '@/server/admin/data';
import { OrdersList } from '@/components/admin/orders-list';
import { ORDER_STATUS } from '@/lib/order-status';

export const metadata: Metadata = { title: 'Pedidos de todas as lojas' };
export const dynamic = 'force-dynamic';

export default async function AllOrders({ searchParams }: { searchParams: Promise<{ q?: string; status?: string }> }) {
  const admin = await requirePlatformAdmin(['superadmin', 'suporte']);
  const sp = await searchParams;
  const q = sp.q?.slice(0, 100) ?? '';
  const status = sp.status && sp.status in ORDER_STATUS ? sp.status : '';
  const ip = await clientIp();
  const orders = await withPlatform(async tx => {
    await auditDataView(tx, { userId: admin.userId, ip }, 'pedidos', null, q || status);
    return listAllOrders(tx, { q, status: status || undefined, limit: 200 });
  });
  return (
    <>
      <PageHeader title="Pedidos de todas as lojas" description="Os 200 mais recentes. Busque por cliente, telefone ou loja." />
      <form className="mb-4 flex flex-wrap gap-2" role="search">
        <label htmlFor="q" className="sr-only">Buscar</label>
        <input id="q" name="q" defaultValue={q} placeholder="Nome, telefone ou loja" className="h-11 min-w-0 flex-1 rounded-lg border-0 px-3 ring-1 ring-stone-300 dark:bg-stone-900 dark:ring-stone-700" />
        <label htmlFor="status" className="sr-only">Situação</label>
        <select id="status" name="status" defaultValue={status} className="h-11 rounded-lg border-0 px-3 ring-1 ring-stone-300 dark:bg-stone-900 dark:ring-stone-700">
          <option value="">Todas as situações</option>
          {Object.entries(ORDER_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <button className="h-11 rounded-lg bg-stone-900 px-5 text-white dark:bg-white dark:text-stone-900">Buscar</button>
      </form>
      <OrdersList orders={orders} showStore />
    </>
  );
}
