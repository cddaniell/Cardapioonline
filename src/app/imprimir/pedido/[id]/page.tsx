import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { requireTenant } from '@/server/auth/next';
import { can } from '@/server/authz/access';
import { hasFeature } from '@/server/authz/entitlements';
import { withTenant } from '@/server/db';
import * as orders from '@/server/orders/admin';
import { formatCents } from '@/lib/money';
import { formatTime, localDate } from '@/lib/hours';
import { PAYMENT_LABEL, ORDER_STATUS } from '@/lib/order-status';
import { formatPhone } from '@/lib/text';
import { PrintControls } from './print';
import { qrSvg } from '@/server/qrcode';
import { routeLink } from '@/lib/courier';

export const metadata: Metadata = { title: 'Imprimir pedido', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/** Comanda para impressora térmica (58 ou 80 mm). Fica fora do layout do painel para sair só o pedido. */
export default async function PrintOrder({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ largura?: string }> }) {
  const { access } = await requireTenant();
  if (!can(access, 'pedidos.visualizar') || !hasFeature(access.entitlements, 'impressao')) notFound();
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const width = (await searchParams).largura === '58' ? 58 : 80;
  const { store, o } = await withTenant(access.tenantId, async tx => {
    const store = await orders.storeForOrders(tx);
    return { store, o: await orders.loadStoreOrder(tx, store.id, id.data) };
  });
  if (!o) notFound();
  const tz = store.timezone;
  // QR Code da rota para o entregador apontar a câmera (ponto marcado ou, sem ele, o endereço).
  const routeQr = o.fulfillment === 'entrega' ? await qrSvg(routeLink(o.location, [o.street && `${o.street}, ${o.streetNumber ?? ''}`, o.areaName])) : null;
  const [y, m, d] = localDate(o.createdAt, tz).split('-');
  const change = o.paymentMethod === 'dinheiro' && o.changeForCents ? o.changeForCents - o.totalCents : null;
  const line = <hr className="my-2 border-0 border-t border-dashed border-black" />;
  const row = (a: React.ReactNode, b: React.ReactNode, strong = false) => (
    <p className={`flex justify-between gap-2 ${strong ? 'text-[1.15em] font-bold' : ''}`}><span>{a}</span><span className="shrink-0">{b}</span></p>
  );

  return (
    <main className="bg-white p-3 text-black print:p-0">
      <style>{`@page { size: ${width}mm auto; margin: 2mm; } html, body { background: #fff !important; color: #000 !important; }`}</style>
      <PrintControls id={o.id} width={width} />
      <article className="font-mono leading-snug" style={{ width: `${width - 4}mm`, fontSize: width === 58 ? '11px' : '13px' }} data-testid="comanda">
        <p className="text-center font-bold">{store.name}</p>
        <p className="text-center text-[1.6em] font-bold">PEDIDO #{o.number}</p>
        {o.isTest && <p className="text-center font-bold">*** PEDIDO DE TESTE ***</p>}
        <p className="text-center">{d}/{m}/{y} {formatTime(o.createdAt, tz)}</p>
        <p className="text-center font-bold uppercase">{o.fulfillment === 'entrega' ? 'Entrega' : 'Retirada no balcão'}</p>
        {o.status === 'cancelado' && <p className="text-center font-bold">*** {ORDER_STATUS.cancelado.toUpperCase()} ***</p>}
        {line}
        {o.items.map((i, k) => (
          <div key={k} className="mb-1">
            {row(<strong>{i.quantity}x {i.name}{i.sizeName ? ` (${i.sizeName})` : ''}</strong>, formatCents(i.lineTotalCents))}
            {i.options.map((op, j) => <p key={j} className="pl-3">+ {op.optionName}</p>)}
            {i.notes && <p className="pl-3 font-bold">OBS: {i.notes}</p>}
          </div>
        ))}
        {line}
        {row('Produtos', formatCents(o.subtotalCents))}
        {o.fulfillment === 'entrega' && row('Entrega', o.deliveryFeeCents ? formatCents(o.deliveryFeeCents) : 'grátis')}
        {o.discountCents > 0 && row('Desconto', `- ${formatCents(o.discountCents)}`)}
        {o.surchargeCents > 0 && row('Acréscimo', formatCents(o.surchargeCents))}
        {row('TOTAL', formatCents(o.totalCents), true)}
        {o.editedAt && <p className="font-bold">PEDIDO ALTERADO PELA LOJA</p>}
        {o.pixPaid ? <p className="font-bold">PAGO pelo Pix – não cobrar</p> : <p>Pagamento: {PAYMENT_LABEL[o.paymentMethod]}</p>}
        {change !== null && change > 0 && <p className="font-bold">Troco p/ {formatCents(o.changeForCents!)}: levar {formatCents(change)}</p>}
        {o.notes && <>{line}<p className="font-bold">OBS. DO PEDIDO: {o.notes}</p></>}
        {line}
        <p className="font-bold">{o.customerName}</p>
        {o.customerPhone && <p>{formatPhone(o.customerPhone)}</p>}
        {o.fulfillment === 'entrega' && (
          <>
            <p>{o.street}, {o.streetNumber}{o.complement ? ` – ${o.complement}` : ''}</p>
            <p>{o.areaName}</p>
            {o.reference && <p>Ref.: {o.reference}</p>}
            {routeQr && (
              <div className="mt-1 flex items-center gap-2" data-testid="qr-rota">
                <div className="size-24 shrink-0 [&>svg]:size-full" dangerouslySetInnerHTML={{ __html: routeQr }} />
                <p className="text-xs">ROTA: aponte a câmera do celular.{o.location ? ' Ponto marcado pelo cliente.' : ' Sem ponto no mapa: busca pelo endereço.'}</p>
              </div>
            )}
          </>
        )}
        {line}
        <p className="text-center">.</p>
      </article>
    </main>
  );
}
