import { alertOption } from '@/server/whatsapp/order-alerts';
import { MarketingOptOut } from './marketing';
import { marketingRequestForOrder } from '@/server/marketing/service';
import type { Metadata } from 'next';
import { publicOrigin } from '@/server/origin';
import { notFound } from 'next/navigation';
import { Check, MessageCircle } from 'lucide-react';
import { withPlatform } from '@/server/db';
import { orderPoints } from '@/server/loyalty/service';
import { loadTrackedOrder } from '@/server/orders/checkout';
import { verifyTrackingToken } from '@/server/orders/token';
import { formatCents } from '@/lib/money';
import { orderMessage } from '@/lib/order-message';
import { ORDER_STATUS, PAYMENT_LABEL, trackingSteps, type OrderStatus } from '@/lib/order-status';
import { whatsappLink } from '@/lib/text';
import { formatTime } from '@/lib/hours';
import { textOn } from '@/lib/color';
import { AutoRefresh } from './refresh';
import { PixBox } from './pix';
import { ReviewForm } from './review';
import { canReview, reviewForOrder } from '@/server/reviews/service';
import { orderPix, PIX_STATUS, syncPayment } from '@/server/payments/pix';

export const metadata: Metadata = { title: 'Acompanhar pedido', robots: { index: false, follow: false } };

/** Acompanhamento do pedido pelo cliente. Só abre com o link assinado; não mostra o telefone completo. */
/** Ilustração de cada etapa do pedido (arquivos do próprio projeto). */
const STAGE_ART: Partial<Record<string, string>> = {
  novo: '/img/ilustracoes/pedido-enviado.webp', confirmado: '/img/ilustracoes/em-preparo.webp', em_preparo: '/img/ilustracoes/em-preparo.webp',
  pronto: '/img/ilustracoes/pedido-enviado.webp', pronto_retirada: '/img/ilustracoes/pedido-enviado.webp',
  saiu_entrega: '/img/ilustracoes/saiu-para-entrega.webp', concluido: '/img/ilustracoes/pedido-enviado.webp',
};

export default async function TrackPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ novo?: string }> }) {
  const { token } = await params;
  const orderId = verifyTrackingToken(token);
  if (!orderId) notFound();
  let [o, pix] = await withPlatform(async tx => [await loadTrackedOrder(tx, orderId), await orderPix(tx, orderId)] as const);
  if (!o) notFound();
  // Pix vencido: encerra agora (cancela o pedido e apaga a cobrança) em vez de esperar o painel da loja.
  if (o.status === 'aguardando_pagamento' && pix?.status === 'pendente' && pix.expiresAt < new Date()) {
    await syncPayment(orderId);
    [o, pix] = await withPlatform(async tx => [await loadTrackedOrder(tx, orderId), await orderPix(tx, orderId)] as const);
    if (!o) notFound();
  }
  const points = o.status === 'concluido' ? await withPlatform(tx => orderPoints(tx, orderId)) : 0;
  const marketing = await withPlatform(tx => marketingRequestForOrder(tx, orderId));
  const review = o.status === 'concluido'
    ? await withPlatform(async tx => ({ done: await reviewForOrder(tx, orderId), open: await canReview(tx, orderId) }))
    : null;
  const waiting = o.status === 'aguardando_pagamento';
  const isNew = (await searchParams).novo === '1';
  const trackUrl = `${await publicOrigin()}/pedido/${token}`;
  const message = orderMessage({ ...o, storeName: o.store.name, trackUrl });
  const wa = o.store.whatsapp ? whatsappLink(o.store.whatsapp, message) : null;
  const steps = trackingSteps(o.fulfillment);
  if (o.fulfillment === 'entrega' && o.history.some(h => h.status === 'pronto')) steps.splice(3, 0, 'pronto');
  const current = steps.indexOf(o.status as OrderStatus);
  const final = o.status === 'concluido' || o.status === 'cancelado';
  const alerts = !waiting && !final && !o.isTest ? await withPlatform(tx => alertOption(tx, orderId)) : null;
  const btn = { background: o.store.primaryColor, color: textOn(o.store.primaryColor) };

  return (
    <main className="mx-auto min-h-dvh max-w-xl space-y-5 bg-stone-50 px-4 py-6 text-[17px] text-stone-900 dark:bg-ink dark:text-stone-100">
      <AutoRefresh active={!final && !waiting} />
      {waiting ? (
        <>
          <h1 className="text-2xl font-bold">Pedido #{o.number} · {o.store.name}</h1>
          {pix && (pix.status === 'pendente' || pix.status === 'criando')
            ? <PixBox token={token} image={pix.image} payload={pix.payload} expiresAt={pix.expiresAt.toISOString()} amount={formatCents(pix.amountCents)} />
            : <p className="rounded-xl bg-amber-50 px-4 py-3 font-medium text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">Gerando o Pix… atualize a página em alguns segundos.</p>}
        </>
      ) : (isNew || pix?.status === 'pago') && o.status === 'novo' ? (
        <section className="rounded-2xl bg-white p-5 text-center ring-1 ring-stone-200 dark:bg-graphite dark:ring-stone-800">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/img/ilustracoes/pedido-enviado.webp" alt="" className="mx-auto w-40" />
          <h1 className="mt-3 text-2xl font-bold">{pix?.status === 'pago' ? `Pix pago! Pedido #${o.number} enviado` : `Pedido #${o.number} recebido!`}</h1>
          <p className="mt-2 text-stone-700 dark:text-stone-300">{pix?.status === 'pago' ? <>O pedido já chegou em <strong>{o.store.name}</strong>. Se quiser, avise também pelo WhatsApp.</> : <>Agora toque no botão abaixo para mandar o pedido para <strong>{o.store.name}</strong> pelo WhatsApp.</>}</p>
          {wa && <a href={wa} target="_blank" rel="noopener noreferrer" style={btn} className="mt-4 flex h-16 items-center justify-center gap-2 rounded-2xl text-lg font-bold"><MessageCircle className="size-7" aria-hidden />Enviar pedido no WhatsApp</a>}
          <p className="mt-3 text-sm text-stone-600 dark:text-stone-400">Guarde esta página: ela mostra o andamento do seu pedido.</p>
        </section>
      ) : (
        <section className="flex items-center gap-4" data-testid="etapa-atual">
          {STAGE_ART[o.status] && (
            // A imagem muda junto com a etapa (key) e entra com animação curta; sem animação para quem prefere menos movimento.
            // eslint-disable-next-line @next/next/no-img-element
            <img key={o.status} src={STAGE_ART[o.status]} alt="" className="etapa-entra size-24 shrink-0 object-contain" />
          )}
          <div>
            <h1 className="text-2xl font-bold">Pedido #{o.number} · {o.store.name}</h1>
            <p className="mt-1 font-semibold text-stone-700 dark:text-stone-200">{ORDER_STATUS[o.status as OrderStatus]}</p>
          </div>
        </section>
      )}

      {alerts && (
        <section aria-label="Avisos do pedido" className="rounded-2xl bg-white p-4 ring-1 ring-stone-200 dark:bg-graphite dark:ring-stone-800">
          <h2 className="font-semibold">{alerts.active ? 'Avisos pelo WhatsApp ativados' : 'Receba as etapas pelo WhatsApp'}</h2>
          <p className="mt-1 text-sm text-stone-600 dark:text-stone-300">{alerts.active
            ? 'Só para este pedido. Para parar, envie a mensagem abaixo.'
            : 'Envie a mensagem pronta pelo número do pedido. A loja avisará a cada mudança, sem ofertas.'}</p>
          <a href={whatsappLink(alerts.destination, alerts.command)} target="_blank" rel="noopener noreferrer"
            className="mt-2 flex min-h-12 items-center justify-center gap-2 rounded-xl border border-stone-400 px-3 text-center font-semibold">
            <MessageCircle className="size-5 shrink-0" aria-hidden />{alerts.active ? 'Parar avisos' : 'Ativar avisos pelo WhatsApp'}
          </a>
        </section>
      )}
      {marketing && (marketing.pending || marketing.consent) && (
        <section className="rounded-xl bg-white p-4 text-sm ring-1 ring-stone-200 dark:bg-graphite dark:ring-stone-800">
          {marketing.pending && marketing.destination && <a className="block font-medium underline" href={whatsappLink(marketing.destination, 'ACEITO OFERTAS')}>Confirmar ofertas pelo WhatsApp</a>}
          <MarketingOptOut token={token} />
        </section>
      )}
      {review && (review.done || review.open) && (
        <section aria-label="Avaliação" className="rounded-2xl bg-white p-5 ring-1 ring-stone-200 dark:bg-graphite dark:ring-stone-800">
          {review.done
            ? <p data-testid="avaliacao-feita" className="font-medium">Você avaliou este pedido com {review.done.rating} {review.done.rating === 1 ? 'estrela' : 'estrelas'}. Obrigado!</p>
            : <ReviewForm token={token} color={o.store.primaryColor} onColor={textOn(o.store.primaryColor)} />}
        </section>
      )}
      {points > 0 && <p className="feedback-in rounded-xl bg-emerald-50 px-4 py-3 font-medium text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">{points} {points === 1 ? 'ponto registrado' : 'pontos registrados'} nesta compra.</p>}
      <section aria-labelledby="h-andamento" className="rounded-2xl bg-white p-5 ring-1 ring-stone-200 dark:bg-graphite dark:ring-stone-800">
        <p className="sr-only" role="status" aria-atomic="true">Pedido #{o.number} · {ORDER_STATUS[o.status as OrderStatus]}</p>
        <h2 id="h-andamento" className="text-lg font-bold">Andamento</h2>
        {waiting ? (
          <p className="mt-2 rounded-xl bg-amber-50 px-4 py-3 font-medium text-amber-900 dark:bg-amber-950/40 dark:text-amber-200" data-testid="situacao-pedido">Aguardando o pagamento do Pix.</p>
        ) : o.status === 'cancelado' ? (
          <p className="mt-2 rounded-xl bg-red-50 px-4 py-3 font-medium text-red-800 dark:bg-red-950/40 dark:text-red-300" data-testid="situacao-pedido">Pedido cancelado.{o.cancelReason ? ` Motivo: ${o.cancelReason}` : ''}</p>
        ) : (
          <ol className="mt-3 space-y-3" data-testid="situacao-pedido">
            {steps.map((st, i) => {
              const done = i <= current;
              return (
                <li key={st} className="flex items-center gap-3" aria-current={i === current ? 'step' : undefined}>
                  <span aria-hidden className={`grid size-9 shrink-0 place-items-center rounded-full ${done ? 'bg-emerald-600 text-white' : 'ring-2 ring-stone-300 dark:ring-stone-700'}`}>{done ? <Check className="size-5" /> : i + 1}</span>
                  <span className={i === current ? 'text-lg font-bold' : done ? '' : 'text-stone-500 dark:text-stone-400'}>{ORDER_STATUS[st]}</span>
                </li>
              );
            })}
          </ol>
        )}
        {!final && o.etaMinutes && <p className="mt-4 text-stone-600 dark:text-stone-400">Feito às {formatTime(o.createdAt, o.store.timezone)}. Tempo estimado: {o.etaMinutes} minutos.</p>}
        {!final && <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">Esta página se atualiza sozinha.</p>}
      </section>

      <section aria-labelledby="h-resumo" className="rounded-2xl bg-white p-5 ring-1 ring-stone-200 dark:bg-graphite dark:ring-stone-800">
        <h2 id="h-resumo" className="text-lg font-bold">Resumo</h2>
        <ul className="mt-2 divide-y divide-stone-200 dark:divide-stone-800">
          {o.items.map((i, k) => (
            <li key={k} className="py-2">
              <p className="flex justify-between gap-3"><span>{i.quantity}x {i.name}{i.sizeName ? ` (${i.sizeName})` : ''}</span><span className="shrink-0">{formatCents(i.lineTotalCents)}</span></p>
              {i.options.length > 0 && <p className="text-[15px] text-stone-600 dark:text-stone-400">+ {i.options.map(x => x.optionName).join(', ')}</p>}
              {i.notes && <p className="text-[15px] text-stone-600 dark:text-stone-400">Obs.: {i.notes}</p>}
            </li>
          ))}
        </ul>
        <div className="mt-2 space-y-1 border-t border-stone-200 pt-2 dark:border-stone-800">
          <p className="flex justify-between"><span>Produtos</span><span>{formatCents(o.subtotalCents)}</span></p>
          {o.fulfillment === 'entrega' && <p className="flex justify-between"><span>Entrega ({o.areaName})</span><span>{o.deliveryFeeCents ? formatCents(o.deliveryFeeCents) : 'grátis'}</span></p>}
          {o.discountCents > 0 && <p className="flex justify-between text-emerald-800 dark:text-emerald-300"><span>Desconto</span><span>− {formatCents(o.discountCents)}</span></p>}
          {o.surchargeCents > 0 && <p className="flex justify-between"><span>Acréscimo</span><span>{formatCents(o.surchargeCents)}</span></p>}
          <p className="flex justify-between text-xl font-bold"><span>Total</span><span>{formatCents(o.totalCents)}</span></p>
        </div>
        {o.editedAt && <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-[15px] text-amber-900 dark:bg-amber-950/40 dark:text-amber-200" data-testid="pedido-alterado">A loja alterou este pedido. Os itens e o total acima já estão atualizados.</p>}
        {pix ? <p className="mt-3 text-stone-700 dark:text-stone-300" data-testid="pix-situacao">Pagamento: Pix pelo celular · {PIX_STATUS[pix.status]}{pix.status === 'estornado' ? ' (o valor volta para a sua conta pelo banco)' : ''}.</p> : <p className="mt-3 text-stone-700">Pagamento: {PAYMENT_LABEL[o.paymentMethod]}{o.paymentMethod === 'dinheiro' && o.changeForCents ? ` (troco para ${formatCents(o.changeForCents)})` : ''}, na {o.fulfillment === 'entrega' ? 'entrega' : 'retirada'}.</p>}
        <p className="text-stone-700 dark:text-stone-300">{o.fulfillment === 'entrega' ? `Entrega em ${o.street}, ${o.streetNumber}${o.complement ? ` – ${o.complement}` : ''} – ${o.areaName}.` : 'Retirada na loja.'}</p>
      </section>

      {wa && !isNew && <a href={wa} target="_blank" rel="noopener noreferrer" className="flex h-14 items-center justify-center gap-2 rounded-2xl bg-white text-lg font-semibold ring-1 ring-stone-300 dark:bg-graphite dark:ring-stone-700"><MessageCircle className="size-6" aria-hidden />Falar com a loja no WhatsApp</a>}
      <a href={`/loja/${o.store.slug}`} className="block text-center font-medium underline">Voltar ao cardápio</a>
      <a href={`/loja/${o.store.slug}/privacidade`} className="block text-center text-sm text-stone-600 underline dark:text-stone-400">Seus dados e privacidade</a>
    </main>
  );
}
