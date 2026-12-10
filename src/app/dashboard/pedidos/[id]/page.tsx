import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { ArrowLeft, Bike, Printer, ShoppingBag } from 'lucide-react';
import { Badge, Card, EmptyState, PageHeader } from '@/components/ui/card';
import { requireTenant } from '@/server/auth/next';
import { can } from '@/server/authz/access';
import { hasFeature } from '@/server/authz/entitlements';
import { withTenant } from '@/server/db';
import * as orders from '@/server/orders/admin';
import { trackingToken } from '@/server/orders/token';
import { publicOrigin } from '@/server/origin';
import { formatCents } from '@/lib/money';
import { formatTime } from '@/lib/hours';
import { isFinal, isStale, nextStatuses, ORDER_STATUS, PAYMENT_LABEL, STALE_MINUTES, statusMessage, statusTone } from '@/lib/order-status';
import { formatPhone, whatsappLink } from '@/lib/text';
import { CancelForm, NotifyCustomer, StatusButton } from '../ui';

export const metadata: Metadata = { title: 'Pedido' };
export const dynamic = 'force-dynamic';

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { access } = await requireTenant();
  if (!can(access, 'pedidos.visualizar')) {
    return <><PageHeader title="Pedido" /><EmptyState title="Seu papel não permite ver pedidos." /></>;
  }
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const { store, o } = await withTenant(access.tenantId, async tx => {
    const store = await orders.storeForOrders(tx);
    return { store, o: await orders.loadStoreOrder(tx, store.id, id.data) };
  });
  if (!o) notFound();

  const now = new Date();
  const tz = store.timezone;
  const trackUrl = `${await publicOrigin()}/pedido/${trackingToken(o.id)}`;
  const notify = whatsappLink(o.customerPhone, statusMessage({ ...o, storeName: store.name }, trackUrl));
  const next = can(access, 'pedidos.atualizar_status') ? nextStatuses(o.status, o.fulfillment) : [];
  const canCancel = can(access, 'pedidos.cancelar') && !isFinal(o.status);
  const stale = isStale(o.status, o.createdAt, now);
  const change = o.paymentMethod === 'dinheiro' && o.changeForCents ? o.changeForCents - o.totalCents : null;

  return (
    <>
      <Link href="/dashboard/pedidos" className="mb-3 inline-flex h-10 items-center gap-1 text-sm font-medium text-brand-700 hover:underline dark:text-brand-100">
        <ArrowLeft className="size-4" aria-hidden />Voltar aos pedidos
      </Link>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-bold tracking-tight">Pedido #{o.number}</h1>
        <Badge tone={statusTone(o.status)} className="px-3 py-1 text-sm" data-testid="status-pedido">{ORDER_STATUS[o.status]}</Badge>
        {o.isTest && <Badge tone="brand" className="px-3 py-1 text-sm" data-testid="selo-teste">Pedido de teste</Badge>}
        {o.isTest && <p className="w-full text-sm text-stone-600 dark:text-stone-400">Pedido de teste: não entra nas vendas e não gera taxa. Avance, imprima e conclua para conhecer o painel.</p>}
        <p className="w-full text-stone-600 dark:text-stone-400">
          Feito às {formatTime(o.createdAt, tz)} ({orders.waitingLabel(o.createdAt, now)}){o.etaMinutes ? ` · prazo informado ao cliente: ${o.etaMinutes} min` : ''}
        </p>
        {stale && <p role="alert" className="w-full rounded-lg bg-amber-100 px-4 py-3 font-semibold text-amber-900">Este pedido está esperando confirmação há mais de {STALE_MINUTES} minutos.</p>}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-3">
          <Card>
            <h2 className="text-lg font-semibold">Itens</h2>
            <ul className="mt-2 divide-y divide-stone-200 dark:divide-stone-800">
              {o.items.map((i, k) => (
                <li key={k} className="py-3">
                  <p className="flex justify-between gap-3 text-lg"><span><strong>{i.quantity}x</strong> {i.name}{i.sizeName ? ` (${i.sizeName})` : ''}</span><span className="shrink-0 tabular-nums">{formatCents(i.lineTotalCents)}</span></p>
                  {i.options.map((op, j) => <p key={j} className="pl-6 text-stone-700 dark:text-stone-300">+ {op.optionName}{op.priceCents ? ` (${formatCents(op.priceCents)})` : ''}</p>)}
                  {i.notes && <p className="mt-1 pl-6 font-medium text-amber-800 dark:text-amber-300">Obs.: {i.notes}</p>}
                </li>
              ))}
            </ul>
            <div className="mt-2 space-y-1 border-t border-stone-200 pt-3 dark:border-stone-800">
              <p className="flex justify-between"><span>Produtos</span><span className="tabular-nums">{formatCents(o.subtotalCents)}</span></p>
              {o.fulfillment === 'entrega' && <p className="flex justify-between"><span>Entrega ({o.areaName})</span><span className="tabular-nums">{o.deliveryFeeCents ? formatCents(o.deliveryFeeCents) : 'grátis'}</span></p>}
              <p className="flex justify-between text-xl font-bold"><span>Total</span><span className="tabular-nums">{formatCents(o.totalCents)}</span></p>
            </div>
            {o.notes && <p className="mt-4 rounded-lg bg-amber-50 px-4 py-3 text-amber-900 dark:bg-amber-950 dark:text-amber-200"><strong>Observações do cliente:</strong> {o.notes}</p>}
          </Card>

          <Card>
            <h2 className="text-lg font-semibold">Histórico</h2>
            <ol className="mt-2 space-y-2 text-sm" data-testid="historico">
              {o.log.map((h, k) => (
                <li key={k} className="flex flex-wrap gap-x-2">
                  <span className="tabular-nums text-stone-500">{formatTime(h.at, tz)}</span>
                  <span className="font-medium">{ORDER_STATUS[h.to]}</span>
                  <span className="text-stone-600 dark:text-stone-400">{h.by ? `por ${h.by}` : 'pelo cliente'}</span>
                  {h.reason && <span className="w-full pl-12 text-stone-600 dark:text-stone-400">Motivo: {h.reason}</span>}
                </li>
              ))}
            </ol>
          </Card>
        </div>

        {/* No celular, as ações vêm primeiro. */}
        <div className="order-first space-y-6 lg:order-last lg:col-span-2">
          <Card className="space-y-3">
            <h2 className="text-lg font-semibold">O que fazer agora</h2>
            {next.map(to => <StatusButton key={to} id={o.id} seen={o.status} to={to} />)}
            {o.status === 'cancelado' && <p className="rounded-lg bg-red-50 px-4 py-3 text-red-800 dark:bg-red-950 dark:text-red-200">Cancelado. Motivo: {o.cancelReason}</p>}
            {o.status === 'concluido' && <p className="rounded-lg bg-emerald-50 px-4 py-3 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">Pedido concluído.</p>}
            <NotifyCustomer href={notify} label={`Avisar cliente: ${ORDER_STATUS[o.status].toLowerCase()}`} />
            <p className="text-sm text-stone-600 dark:text-stone-400">Abre o WhatsApp com a mensagem pronta e o link de acompanhamento. A página do cliente já mostra a situação sozinha.</p>
            {hasFeature(access.entitlements, 'impressao') && (
              <a href={`/imprimir/pedido/${o.id}`} target="_blank" className="flex h-12 items-center justify-center gap-2 rounded-lg font-semibold ring-1 ring-stone-300 hover:bg-stone-100 dark:ring-stone-700 dark:hover:bg-stone-800">
                <Printer className="size-5" aria-hidden />Imprimir pedido
              </a>
            )}
            {canCancel && <CancelForm id={o.id} seen={o.status} />}
          </Card>

          <Card className="space-y-2">
            <h2 className="text-lg font-semibold">Cliente</h2>
            <p className="text-lg">{o.customerName}</p>
            <a href={whatsappLink(o.customerPhone)} target="_blank" rel="noopener noreferrer" className="font-medium text-brand-700 underline dark:text-brand-100">{formatPhone(o.customerPhone)}</a>
            <div className="border-t border-stone-200 pt-2 dark:border-stone-800">
              {o.fulfillment === 'entrega' ? (
                <p className="flex gap-2"><Bike className="mt-0.5 size-5 shrink-0" aria-hidden /><span><strong>Entrega</strong><br />{o.street}, {o.streetNumber}{o.complement ? ` – ${o.complement}` : ''}<br />{o.areaName}{o.reference ? <><br />Referência: {o.reference}</> : null}</span></p>
              ) : <p className="flex gap-2"><ShoppingBag className="size-5" aria-hidden /><strong>Retirada na loja</strong></p>}
            </div>
            <div className="border-t border-stone-200 pt-2 dark:border-stone-800">
              <p><strong>Pagamento:</strong> {PAYMENT_LABEL[o.paymentMethod]} na {o.fulfillment === 'entrega' ? 'entrega' : 'retirada'}</p>
              {o.paymentMethod === 'dinheiro' && (change !== null && change > 0
                ? <p className="font-semibold text-amber-800 dark:text-amber-300">Levar troco de {formatCents(change)} (cliente paga com {formatCents(o.changeForCents!)})</p>
                : <p>Sem troco.</p>)}
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
