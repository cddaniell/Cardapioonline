import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Card, PageHeader } from '@/components/ui/card';
import { requireTenant } from '@/server/auth/next';
import { can } from '@/server/authz/access';
import { withTenant } from '@/server/db';
import { centsToInput } from '@/lib/money';
import { currentStore } from '@/server/menu/service';
import { listAreas, loadStoreLocation, loadStoreOps } from '@/server/stores/settings';
import { SettingsTabs } from '../tabs';
import { FulfillmentForm, StoreLocationForm } from '../ui';

export const metadata: Metadata = { title: 'Entrega e pagamento' };

export default async function DeliveryPage() {
  const { access } = await requireTenant();
  if (!can(access, 'loja.configurar')) redirect('/dashboard');
  const { ops, areas, location } = await withTenant(access.tenantId, async tx => {
    const id = (await currentStore(tx)).id;
    return { ops: await loadStoreOps(tx, id), areas: await listAreas(tx, id), location: await loadStoreLocation(tx, id) };
  });
  return (
    <>
      <PageHeader title="Configurações da loja" description="Como o cliente recebe o pedido e como pode pagar." />
      <SettingsTabs active="entrega" />
      <Card>
        <FulfillmentForm initial={{
          delivery: ops.accepts_delivery, pickup: ops.accepts_pickup, pickupEta: ops.pickup_eta_minutes, cash: ops.pay_cash, card: ops.pay_card, pix: ops.pay_pix,
          areas: areas.map(a => ({ id: a.id, name: a.name, fee: centsToInput(a.fee_cents), minOrder: a.min_order_cents ? centsToInput(a.min_order_cents) : '', eta: String(a.eta_minutes), active: a.is_active })),
        }} />
      </Card>
      <Card className="mt-6 space-y-2">
        <h2 className="text-lg font-semibold">Localização da loja no mapa</h2>
        <p className="text-sm text-stone-600 dark:text-stone-400">Aparece no cardápio como “Como chegar” e deixa o mapa do cliente já perto da loja na hora de marcar o endereço.</p>
        <StoreLocationForm initial={location} />
      </Card>
    </>
  );
}
