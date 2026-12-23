import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Card, PageHeader } from '@/components/ui/card';
import { requireTenant } from '@/server/auth/next';
import { can } from '@/server/authz/access';
import { withTenant } from '@/server/db';
import { centsToInput } from '@/lib/money';
import { currentStore } from '@/server/menu/service';
import { deliveryMode, listAreas, listZones, loadStoreLocation, loadStoreOps, requireLocation } from '@/server/stores/settings';
import { DeliveryModeForm, ZonesEditor } from '../zones';
import { SettingsTabs } from '../tabs';
import { FulfillmentForm, StoreLocationForm } from '../ui';

export const metadata: Metadata = { title: 'Entrega e pagamento' };

export default async function DeliveryPage() {
  const { access } = await requireTenant();
  if (!can(access, 'loja.configurar')) redirect('/dashboard');
  const { ops, areas, location, zones, mode, reqLoc } = await withTenant(access.tenantId, async tx => {
    const id = (await currentStore(tx)).id;
    return { ops: await loadStoreOps(tx, id), areas: await listAreas(tx, id), location: await loadStoreLocation(tx, id), zones: await listZones(tx, id), mode: await deliveryMode(tx, id), reqLoc: await requireLocation(tx, id) };
  });
  return (
    <>
      <PageHeader title="Configurações da loja" description="Como o cliente recebe o pedido e como pode pagar." />
      <SettingsTabs active="entrega" />
      <Card className="mb-6 space-y-3">
        <h2 className="text-lg font-semibold">Como cobrar a entrega</h2>
        <p className="text-sm text-stone-600 dark:text-stone-400">Agora: <strong>{mode === 'mapa' ? 'por zona no mapa' : 'por bairro'}</strong>. Monte as zonas logo abaixo antes de trocar para o mapa.</p>
        <DeliveryModeForm mode={mode} requireLocation={reqLoc} />
      </Card>
      <Card>
        {mode === 'mapa' && <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">A entrega está sendo cobrada por zona no mapa: a lista de bairros abaixo fica guardada, mas não aparece para o cliente.</p>}
        <FulfillmentForm initial={{
          delivery: ops.accepts_delivery, pickup: ops.accepts_pickup, pickupEta: ops.pickup_eta_minutes, cash: ops.pay_cash, card: ops.pay_card, pix: ops.pay_pix,
          areas: areas.map(a => ({ id: a.id, name: a.name, fee: centsToInput(a.fee_cents), minOrder: a.min_order_cents ? centsToInput(a.min_order_cents) : '', eta: String(a.eta_minutes), active: a.is_active })),
        }} />
      </Card>
      <Card className="mt-6 space-y-3">
        <h2 className="text-lg font-semibold">Zonas de entrega no mapa</h2>
        <p className="text-sm text-stone-600 dark:text-stone-400">Desenhe cada região no mapa (ou use um raio a partir da loja), dê um nome e defina taxa, pedido mínimo e tempo. Se o endereço cair em duas zonas, vale a menor.</p>
        <ZonesEditor store={location} zones={zones.map(z => ({
          id: z.id, name: z.name, fee: centsToInput(z.fee_cents), minOrder: z.min_order_cents ? centsToInput(z.min_order_cents) : '', eta: String(z.eta_minutes), active: z.is_active,
          kind: z.zone_kind, radiusKm: z.radius_m ? String(z.radius_m / 1000).replace('.', ',') : '3', polygon: z.polygon ?? [], color: z.color ?? '#2563eb',
        }))} />
      </Card>
      <Card className="mt-6 space-y-2">
        <h2 className="text-lg font-semibold">Localização da loja no mapa</h2>
        <p className="text-sm text-stone-600 dark:text-stone-400">Aparece no cardápio como “Como chegar” e deixa o mapa do cliente já perto da loja na hora de marcar o endereço.</p>
        <StoreLocationForm initial={location} />
      </Card>
    </>
  );
}
