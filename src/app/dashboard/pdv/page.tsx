import type { Metadata } from 'next';
import { EmptyState, PageHeader, Stat } from '@/components/ui/card';
import { requireTenant } from '@/server/auth/next';
import { can } from '@/server/authz/access';
import { withTenant } from '@/server/db';
import { storeForOrders, dayBounds } from '@/server/orders/admin';
import { loadStoreForStaff } from '@/server/storefront/service';
import { counterSalesToday } from '@/server/pos/service';
import { formatCents } from '@/lib/money';
import { PdvScreen } from './screen';
import Link from 'next/link';
import { hasFeature } from '@/server/authz/entitlements';

export const metadata: Metadata = { title: 'PDV (balcão)' };
export const dynamic = 'force-dynamic';

export default async function PdvPage() {
  const { access } = await requireTenant();
  if (!can(access, 'pedidos.criar')) return <><PageHeader title="PDV" /><EmptyState title="Seu papel não permite registrar vendas." /></>;
  const { menu, today, cashOpen, storeId } = await withTenant(access.tenantId, async tx => {
    const s = await storeForOrders(tx);
    const { start, end } = dayBounds(new Date(), s.timezone);
    const [c] = await tx`SELECT 1 FROM cash_sessions WHERE store_id = ${s.id} AND closed_at IS NULL`;
    return { menu: await loadStoreForStaff(tx, s.id), today: await counterSalesToday(tx, s.id, start, end), cashOpen: !!c, storeId: s.id as string };
  });
  const cashHint = !cashOpen && can(access, 'caixa.operar') && hasFeature(access.entitlements, 'pdv');
  return (
    <>
      <PageHeader title="PDV (balcão)" description="Venda no balcão: escolha os itens, a forma de pagamento e registre. Venda de balcão não conta no limite do plano." />
      {cashHint && <p className="mb-4 rounded-xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900 ring-1 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-200" data-testid="aviso-caixa-fechado">O caixa está fechado: as vendas em dinheiro não entram na conferência. <Link href="/dashboard/caixa" className="underline">Abrir caixa</Link></p>}
      <section aria-label="Balcão hoje" className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-5" data-testid="resumo-pdv">
        <Stat label="Vendas no balcão hoje" value={today.count} />
        <Stat label="Total" value={formatCents(today.totalCents)} />
        <Stat label="Dinheiro" value={formatCents(today.byPayment.dinheiro)} />
        <Stat label="Cartão" value={formatCents(today.byPayment.cartao)} />
        <Stat label="Pix" value={formatCents(today.byPayment.pix)} />
      </section>
      {!menu || menu.categories.length === 0
        ? <EmptyState title="Nenhum produto no cardápio.">Cadastre produtos em Cardápio para vender no balcão.</EmptyState>
        : <PdvScreen store={menu} storeId={storeId} />}
    </>
  );
}
