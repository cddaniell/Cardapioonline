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

export const metadata: Metadata = { title: 'PDV (balcão)' };
export const dynamic = 'force-dynamic';

export default async function PdvPage() {
  const { access } = await requireTenant();
  if (!can(access, 'pedidos.criar')) return <><PageHeader title="PDV" /><EmptyState title="Seu papel não permite registrar vendas." /></>;
  const { menu, today } = await withTenant(access.tenantId, async tx => {
    const s = await storeForOrders(tx);
    const { start, end } = dayBounds(new Date(), s.timezone);
    return { menu: await loadStoreForStaff(tx, s.id), today: await counterSalesToday(tx, s.id, start, end) };
  });
  return (
    <>
      <PageHeader title="PDV (balcão)" description="Venda no balcão: escolha os itens, a forma de pagamento e registre. Venda de balcão não paga taxa da plataforma." />
      <section aria-label="Balcão hoje" className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-5" data-testid="resumo-pdv">
        <Stat label="Vendas no balcão hoje" value={today.count} />
        <Stat label="Total" value={formatCents(today.totalCents)} />
        <Stat label="Dinheiro" value={formatCents(today.byPayment.dinheiro)} />
        <Stat label="Cartão" value={formatCents(today.byPayment.cartao)} />
        <Stat label="Pix" value={formatCents(today.byPayment.pix)} />
      </section>
      {!menu || menu.categories.length === 0
        ? <EmptyState title="Nenhum produto no cardápio.">Cadastre produtos em Cardápio para vender no balcão.</EmptyState>
        : <PdvScreen store={menu} />}
    </>
  );
}
