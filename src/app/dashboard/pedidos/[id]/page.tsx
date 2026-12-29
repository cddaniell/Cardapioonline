import { StepButton } from '../../cozinha/ui';
import { noticeLink } from '@/server/orders/notice-link';
import { orderAlertHistory } from '@/server/whatsapp/order-alerts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { ArrowLeft, Bike, MapPin, Printer, ShoppingBag } from 'lucide-react';
import { mapsLink } from '@/lib/geo';
import { Badge, Card, EmptyState, PageHeader } from '@/components/ui/card';
import { requireTenant } from '@/server/auth/next';
import { storeCustomerBlocked } from '@/server/customers/account';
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
import { CancelForm, NotifyCustomer, RefundPixForm, StatusButton, CustomerBlockForm } from '../ui';
import { orderPix, PIX_STATUS } from '@/server/payments/pix';
import { editBlock, listChanges } from '@/server/orders/edit';
import { loadStoreForStaff } from '@/server/storefront/service';
import { AddItems, AddressForm, CustomerForm, ItemNote, ItemQty, PaymentForm, ValuesForm } from './edit';

export const metadata: Metadata = { title: 'Pedido' };
export const dynamic = 'force-dynamic';

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { access } = await requireTenant();
  if (!can(access, 'pedidos.visualizar')) {
    return <><PageHeader title="Pedido" /><EmptyState title="Seu papel não permite ver pedidos." /></>;
  }
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const { store, o, pix, changes, menu, account, alerts } = await withTenant(access.tenantId, async tx => {
    const store = await orders.storeForOrders(tx);
    const o = await orders.loadStoreOrder(tx, store.id, id.data);
    const canItems = !!o && can(access, 'pedidos.criar') && !editBlock(o);
    return {
      store, o, pix: o ? await orderPix(tx, o.id) : null, changes: o ? await listChanges(tx, store.id, o.id) : [],
      menu: canItems ? await loadStoreForStaff(tx, store.id) : null,
      account: o ? await storeCustomerBlocked(tx, store.id, o.id) : null,
      alerts: o ? await orderAlertHistory(tx, store.id, o.id) : [],
    };
  });
  if (!o) notFound();
  // Edição: quem pode o quê (o servidor confere de novo em cada ação).
  const block = editBlock(o);
  const pixPaid = pix?.status === 'pago';
  const editItems = !block && can(access, 'pedidos.criar');
  const editValues = !block && can(access, 'descontos.aplicar') && !pixPaid;
  const editOther = !block && can(access, 'pedidos.atualizar_status');

  const now = new Date();
  const tz = store.timezone;
  const origin = await publicOrigin();
  const trackUrl = `${origin}/pedido/${trackingToken(o.id)}`;
  const notify = o.customerPhone ? whatsappLink(o.customerPhone, statusMessage({ ...o, storeName: store.name }, trackUrl)) : null;
  const next = can(access, 'pedidos.atualizar_status') ? nextStatuses(o.status, o.fulfillment) : [];
  const canCancel = can(access, 'pedidos.cancelar') && !isFinal(o.status);
  const stale = isStale(o.status, o.createdAt, now);
  const change = o.paymentMethod === 'dinheiro' && o.changeForCents ? o.changeForCents - o.totalCents : null;

  return (
    <>
      <Link href="/dashboard/pedidos" className="mb-3 inline-flex h-10 items-center gap-1 text-sm font-medium text-brand-700 underline dark:text-brand-100">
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
                <li key={i.id ?? k} className="py-3" data-testid="item-pedido">
                  <p className="flex justify-between gap-3 text-lg"><span><strong>{i.quantity}x</strong> {i.name}{i.sizeName ? ` (${i.sizeName})` : ''}</span><span className="shrink-0 tabular-nums">{formatCents(i.lineTotalCents)}</span></p>
                  {i.options.map((op, j) => <p key={j} className="pl-6 text-stone-700 dark:text-stone-300">+ {op.optionName}{op.priceCents ? ` (${formatCents(op.priceCents)})` : ''}</p>)}
                  {i.notes && <p className="mt-1 pl-6 font-medium text-amber-800 dark:text-amber-300">Obs.: {i.notes}</p>}
                  {editItems && <>
                    {!pixPaid && <ItemQty id={o.id} version={o.version} itemId={i.id} quantity={i.quantity} name={i.name} />}
                    <ItemNote id={o.id} version={o.version} itemId={i.id} notes={i.notes} />
                  </>}
                </li>
              ))}
            </ul>
            <div className="mt-2 space-y-1 border-t border-stone-200 pt-3 dark:border-stone-800">
              <p className="flex justify-between"><span>Produtos</span><span className="tabular-nums">{formatCents(o.subtotalCents)}</span></p>
              {o.fulfillment === 'entrega' && <p className="flex justify-between"><span>Entrega ({o.areaName})</span><span className="tabular-nums">{o.deliveryFeeCents ? formatCents(o.deliveryFeeCents) : 'grátis'}</span></p>}
              {o.discountCents > 0 && <p className="flex justify-between text-emerald-800 dark:text-emerald-300"><span>Desconto</span><span className="tabular-nums">− {formatCents(o.discountCents)}</span></p>}
              {o.surchargeCents > 0 && <p className="flex justify-between"><span>Acréscimo</span><span className="tabular-nums">{formatCents(o.surchargeCents)}</span></p>}
              <p className="flex justify-between text-xl font-bold"><span>Total</span><span className="tabular-nums" data-testid="total-pedido">{formatCents(o.totalCents)}</span></p>
            </div>
            {o.notes && <p className="mt-4 rounded-lg bg-amber-50 px-4 py-3 text-amber-900 dark:bg-amber-950 dark:text-amber-200"><strong>Observações do cliente:</strong> {o.notes}</p>}
          </Card>

          {(editItems || editValues || editOther) && (
            <Card className="space-y-3" data-testid="editar-pedido">
              <h2 className="text-lg font-semibold">Alterar pedido</h2>
              {pixPaid && <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">Pago por Pix: o valor e a forma de pagamento ficam travados. Para trocar itens, cancele (o Pix volta ao cliente) e faça um pedido novo.</p>}
              {editItems && !pixPaid && menu && <Section title="Adicionar itens"><AddItems id={o.id} version={o.version} store={menu} /></Section>}
              {editValues && <Section title="Desconto, acréscimo e taxa"><ValuesForm id={o.id} version={o.version} discountCents={o.discountCents} surchargeCents={o.surchargeCents} deliveryFeeCents={o.deliveryFeeCents} delivery={o.fulfillment === 'entrega'} /></Section>}
              {editOther && !pixPaid && <Section title="Forma de pagamento"><PaymentForm id={o.id} version={o.version} payment={o.paymentMethod} changeForCents={o.changeForCents} /></Section>}
              {editOther && o.fulfillment === 'entrega' && <Section title="Endereço de entrega"><AddressForm id={o.id} version={o.version} street={o.street ?? ''} streetNumber={o.streetNumber ?? ''} complement={o.complement} reference={o.reference} /></Section>}
              {editOther && <Section title="Cliente e observação"><CustomerForm id={o.id} version={o.version} name={o.customerName} phone={o.customerPhone} notes={o.notes} /></Section>}
            </Card>
          )}
          {block && !o.tabOpen && o.status !== 'aguardando_pagamento' && <p className="text-sm text-stone-600 dark:text-stone-400" data-testid="sem-edicao">{block}</p>}

          {changes.length > 0 && (
            <Card>
              <h2 className="text-lg font-semibold">Alterações</h2>
              <ol className="mt-2 space-y-2 text-sm" data-testid="alteracoes">
                {changes.map(c => (
                  <li key={c.version}>
                    <span className="tabular-nums text-stone-500">{formatTime(c.at, tz)}</span> <span className="font-medium">{c.summary}</span>{' '}
                    <span className="text-stone-600 dark:text-stone-400">{c.by ? `por ${c.by}` : ''}{c.beforeCents !== c.afterCents ? ` · total ${formatCents(c.beforeCents)} → ${formatCents(c.afterCents)}` : ''}</span>
                    {c.reason && <span className="block pl-12 text-stone-600 dark:text-stone-400">Motivo: {c.reason}</span>}
                  </li>
                ))}
              </ol>
            </Card>
          )}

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

          {alerts.length > 0 && (
            <details className="rounded-xl bg-white p-4 ring-1 ring-stone-200 dark:bg-stone-900 dark:ring-stone-800" data-testid="historico-avisos">
              <summary className="min-h-11 cursor-pointer py-2 text-lg font-semibold">Histórico de notificações ({alerts.length})</summary>
              <ol className="mt-2 space-y-2 text-sm">
                {alerts.map((a, k) => (
                  <li key={k} className="flex flex-wrap gap-x-2">
                    <span className="tabular-nums text-stone-600 dark:text-stone-400">{formatTime(a.at, tz)}</span>
                    <span className="font-medium">WhatsApp · {ORDER_STATUS[a.status]}</span>
                    <span>{a.label}{a.receiptAt && a.label !== 'Enviado' ? ` às ${formatTime(a.receiptAt, tz)}` : ''}</span>
                    {a.attempts > 1 && <span className="text-stone-600 dark:text-stone-400">({a.attempts} tentativas)</span>}
                  </li>
                ))}
              </ol>
              <p className="mt-2 text-xs text-stone-600 dark:text-stone-400">"Enviado" quer dizer que a Meta aceitou. "Entregue" e "Lido" só aparecem quando a Meta confirma.</p>
            </details>
          )}
        </div>

        {/* No celular, as ações vêm primeiro. */}
        <div className="order-first space-y-6 lg:order-last lg:col-span-2">
          <Card className="space-y-3">
            <h2 className="text-lg font-semibold">O que fazer agora</h2>
            {next.length > 0 && o.status === 'em_preparo' && o.fulfillment === 'entrega' && hasFeature(access.entitlements, 'cozinha') &&
              <StepButton id={o.id} seen="em_preparo" label="Marcar como pronto" />}
            {next.map(to => <StatusButton key={to} id={o.id} seen={o.status} to={to} notify={noticeLink(origin, store.name, o, to)} />)}
            {o.status === 'cancelado' && <p className="rounded-lg bg-red-50 px-4 py-3 text-red-800 dark:bg-red-950 dark:text-red-200">Cancelado. Motivo: {o.cancelReason}</p>}
            {o.status === 'concluido' && <p className="rounded-lg bg-emerald-50 px-4 py-3 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">Pedido concluído.</p>}
            {account?.hasAccount && can(access, 'pedidos.cancelar') && <CustomerBlockForm id={o.id} blocked={account.blocked} reason={account.reason} />}
            {notify && <>
              <NotifyCustomer href={notify} label={`Avisar cliente: ${ORDER_STATUS[o.status].toLowerCase()}`} />
              <p className="text-sm text-stone-600 dark:text-stone-400">Abre o WhatsApp com a mensagem pronta e o link de acompanhamento. A página do cliente já mostra a situação sozinha.</p>
            </>}
            {hasFeature(access.entitlements, 'impressao') && (
              <a href={`/imprimir/pedido/${o.id}`} target="_blank" className="flex h-12 items-center justify-center gap-2 rounded-lg font-semibold ring-1 ring-stone-300 hover:bg-stone-100 dark:ring-stone-700 dark:hover:bg-stone-800">
                <Printer className="size-5" aria-hidden />Imprimir pedido
              </a>
            )}
            {o.status === 'aguardando_pagamento' && <p className="rounded-lg bg-amber-50 px-4 py-3 text-amber-900 dark:bg-amber-950 dark:text-amber-200" data-testid="aguardando-pix">O cliente ainda não pagou o Pix. O pedido entra na fila (e toca o alarme) assim que o pagamento cair. Se não pagar em 30 minutos, é cancelado sozinho.</p>}
            {o.status === 'cancelado' && pix?.status === 'pago' && can(access, 'pedidos.cancelar') && (
              <div className="space-y-2 rounded-lg bg-red-50 p-3 dark:bg-red-950">
                <p className="text-sm font-medium text-red-900 dark:text-red-200">Este pedido foi pago por Pix e o dinheiro ainda não voltou para o cliente.</p>
                <RefundPixForm id={o.id} />
              </div>
            )}
            {canCancel && <CancelForm id={o.id} seen={o.status} />}
          </Card>

          <Card className="space-y-2">
            <h2 className="text-lg font-semibold">Cliente</h2>
            <p className="text-lg">{o.customerName}</p>
            {o.customerPhone ? <a href={whatsappLink(o.customerPhone)} target="_blank" rel="noopener noreferrer" className="font-medium text-brand-700 underline dark:text-brand-100">{formatPhone(o.customerPhone)}</a>
              : <p className="text-sm text-stone-600 dark:text-stone-400">Sem telefone (venda no balcão ou na mesa).</p>}
            <div className="border-t border-stone-200 pt-2 dark:border-stone-800">
              {o.fulfillment === 'entrega' ? (
                <p className="flex gap-2"><Bike className="mt-0.5 size-5 shrink-0" aria-hidden /><span><strong>Entrega</strong><br />{o.street}, {o.streetNumber}{o.complement ? ` – ${o.complement}` : ''}<br />{o.areaName}{o.reference ? <><br />Referência: {o.reference}</> : null}
                  {o.location && <><br /><a href={mapsLink(o.location.lat, o.location.lng)} target="_blank" rel="noopener noreferrer" data-testid="ver-no-mapa" className="mt-1 inline-flex items-center gap-1 font-medium text-brand-700 underline dark:text-brand-100"><MapPin className="size-4" aria-hidden />Ver localização no mapa</a></>}</span></p>
              ) : <p className="flex gap-2"><ShoppingBag className="size-5" aria-hidden /><strong>Retirada na loja</strong></p>}
            </div>
            <div className="border-t border-stone-200 pt-2 dark:border-stone-800">
              {pix ? (
                <p data-testid="pix-status"><strong>Pagamento:</strong> Pix online · <Badge tone={pix.status === 'pago' ? 'success' : pix.status === 'pendente' || pix.status === 'criando' ? 'warning' : 'neutral'}>{PIX_STATUS[pix.status]}</Badge>
                  {pix.paidAt && <span className="block text-sm text-stone-600 dark:text-stone-400">Pago às {formatTime(pix.paidAt, tz)}. Não cobre de novo na {o.fulfillment === 'entrega' ? 'entrega' : 'retirada'}.</span>}
                  {pix.splitFeeCents > 0 && pix.status === 'pago' && <span className="block text-sm text-stone-600 dark:text-stone-400">Taxa da plataforma ({formatCents(pix.splitFeeCents)}) já separada no Pix e abatida da fatura.</span>}
                </p>
              ) : <p><strong>Pagamento:</strong> {PAYMENT_LABEL[o.paymentMethod]} na {o.fulfillment === 'entrega' ? 'entrega' : 'retirada'}</p>}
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

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className="rounded-xl ring-1 ring-stone-200 dark:ring-stone-800">
      <summary className="cursor-pointer px-4 py-3 font-medium">{title}</summary>
      <div className="px-4 pb-4">{children}</div>
    </details>
  );
}
