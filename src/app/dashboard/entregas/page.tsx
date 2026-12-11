import type { Metadata } from 'next';
import Link from 'next/link';
import { MapPin, Phone } from 'lucide-react';
import { Badge, Card, EmptyState, PageHeader, Stat } from '@/components/ui/card';
import { requireTenant } from '@/server/auth/next';
import { can } from '@/server/authz/access';
import { withTenant } from '@/server/db';
import { storeForOrders, waitingLabel } from '@/server/orders/admin';
import { deliveriesToday, listActiveDeliveries } from '@/server/deliveries/service';
import { activeDeliveryAreas } from '@/server/stores/settings';
import { formatCents } from '@/lib/money';
import { mapsLink } from '@/lib/geo';
import { nextStatuses, ORDER_STATUS, PAYMENT_LABEL, statusTone } from '@/lib/order-status';
import { formatPhone, whatsappLink } from '@/lib/text';
import { StatusButton } from '../pedidos/ui';

export const metadata: Metadata = { title: 'Entregas' };
export const dynamic = 'force-dynamic';

export default async function DeliveriesPage() {
  const { access } = await requireTenant();
  if (!can(access, 'entregas.gerenciar')) {
    return <><PageHeader title="Entregas" /><EmptyState title="Seu papel não permite ver as entregas.">Peça acesso ao responsável pelo estabelecimento.</EmptyState></>;
  }
  const now = new Date();
  const { list, today, areas, city } = await withTenant(access.tenantId, async tx => {
    const store = await storeForOrders(tx);
    const [{ city }] = await tx`SELECT coalesce(city, '') AS city FROM stores WHERE id = ${store.id}`;
    return {
      list: await listActiveDeliveries(tx, store.id), today: await deliveriesToday(tx, store.id, store.timezone, now),
      areas: await activeDeliveryAreas(tx, store.id), city: city as string,
    };
  });
  const canMove = can(access, 'pedidos.atualizar_status');
  const onTheWay = list.filter(d => d.status === 'saiu_entrega').length;

  return (
    <>
      <PageHeader title="Entregas" description="Pedidos para entregar agora, o endereço no mapa e os setores com a taxa de cada um." />
      <section aria-label="Resumo das entregas" className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Para entregar" value={list.length} />
        <Stat label="Na rua agora" value={onTheWay} />
        <Stat label="Entregas hoje" value={today.total} />
        <Stat label="Taxas de entrega hoje" value={formatCents(today.feesCents)} />
      </section>

      <h2 className="mb-3 text-lg font-semibold">Em andamento</h2>
      {list.length === 0 ? <EmptyState title="Nenhuma entrega em andamento.">Quando chegar um pedido de entrega, ele aparece aqui.</EmptyState> : (
        <ul className="grid gap-3 md:grid-cols-2" data-testid="lista-entregas">
          {list.map(d => {
            const map = d.location ? mapsLink(d.location.lat, d.location.lng) : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([d.address, d.areaName, city].filter(Boolean).join(', '))}`;
            const next = nextStatuses(d.status, 'entrega').filter(s => s !== 'cancelado');
            return (
              <li key={d.id}>
                <Card className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <Link href={`/dashboard/pedidos/${d.id}`} className="text-lg font-bold hover:underline">Pedido #{d.number}</Link>
                    <Badge tone={statusTone(d.status)}>{ORDER_STATUS[d.status]}</Badge>
                  </div>
                  <p className="font-medium">{d.customerName} <span className="text-sm font-normal text-stone-500">· {waitingLabel(d.createdAt, now)}</span></p>
                  <p>{d.address}<br /><span className="text-stone-600 dark:text-stone-400">{d.areaName}{d.reference ? ` · Ref.: ${d.reference}` : ''}</span></p>
                  <p className="text-sm">
                    {d.pixPaid ? <strong className="text-emerald-700">Já pago no Pix – não cobrar</strong>
                      : <>Cobrar <strong>{formatCents(d.totalCents)}</strong> · {PAYMENT_LABEL[d.paymentMethod]}{d.paymentMethod === 'dinheiro' && d.changeForCents ? ` · troco para ${formatCents(d.changeForCents)}` : ''}</>}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <a href={map} target="_blank" rel="noopener noreferrer" data-testid="entrega-mapa" className="inline-flex h-11 items-center gap-2 rounded-lg px-3 font-medium ring-1 ring-stone-300 dark:ring-stone-700">
                      <MapPin className="size-4" aria-hidden />{d.location ? 'Abrir no mapa (ponto marcado)' : 'Abrir endereço no mapa'}
                    </a>
                    <a href={whatsappLink(d.customerPhone)} target="_blank" rel="noopener noreferrer" className="inline-flex h-11 items-center gap-2 rounded-lg px-3 font-medium ring-1 ring-stone-300 dark:ring-stone-700">
                      <Phone className="size-4" aria-hidden />{formatPhone(d.customerPhone)}
                    </a>
                  </div>
                  {canMove && next.length > 0 && <div className="grid gap-2 sm:grid-cols-2">{next.map(to => <StatusButton key={to} id={d.id} seen={d.status} to={to} size="md" />)}</div>}
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">Setores de entrega</h2>
            {can(access, 'loja.configurar') && <Link href="/dashboard/configuracoes/entrega" className="text-sm font-medium text-brand-700 underline dark:text-brand-100">Editar setores e taxas</Link>}
          </div>
          {areas.length === 0 ? <p className="mt-2 text-sm text-stone-600">Nenhum setor cadastrado. Sem setor, o cliente não consegue pedir entrega.</p> : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-sm" data-testid="tabela-setores">
                <thead><tr className="text-left text-stone-500"><th className="py-1 pr-3 font-medium">Setor</th><th className="pr-3 font-medium">Taxa</th><th className="pr-3 font-medium">Mínimo</th><th className="pr-3 font-medium">Tempo</th><th className="font-medium">Situação</th></tr></thead>
                <tbody className="divide-y divide-stone-200 dark:divide-stone-800">
                  {areas.map(a => (
                    <tr key={a.id}>
                      <td className="py-2 pr-3 font-medium">{a.name}</td>
                      <td className="pr-3">{a.fee_cents ? formatCents(a.fee_cents) : 'grátis'}</td>
                      <td className="pr-3">{a.min_order_cents ? formatCents(a.min_order_cents) : '—'}</td>
                      <td className="pr-3">{a.eta_minutes} min</td>
                      <td>{a.is_active ? <Badge tone="success">Atendendo</Badge> : <Badge>Pausado</Badge>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        <Card>
          <h2 className="text-lg font-semibold">Entregas de hoje por setor</h2>
          {today.byArea.length === 0 ? <p className="mt-2 text-sm text-stone-600">Nenhuma entrega hoje ainda.</p> : (
            <ul className="mt-3 divide-y divide-stone-200 text-sm dark:divide-stone-800">
              {today.byArea.map(r => <li key={r.area} className="flex justify-between py-2"><span>{r.area}</span><span><strong>{r.qty}</strong> · {formatCents(r.fees)}</span></li>)}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
