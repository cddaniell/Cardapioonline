'use client';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { clearDraft, readDraft, writeDraft } from '@/components/form-draft';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Bike, Minus, Plus, QrCode, ShoppingBag, Trash2 } from 'lucide-react';
import { PIX_MINUTES } from '@/lib/cpf';
import type { PublicStore } from '@/server/storefront/service';
import { formatCents, parseMoney } from '@/lib/money';
import { priceCart, priceSelection } from '@/lib/cart';
import { placeOrderAction, quoteCouponAction } from '../actions';
import { loadCustomer, saveCustomer, saveLastOrder, useCart } from '../cart';
import { MapPicker, type LatLng } from '@/components/map-picker';
import { findZone } from '@/lib/zones';

/**
 * Finalizar pedido (exige conta de cliente com os termos aceitos; nome e WhatsApp vêm da conta). Uma coluna, campos grandes, o total sempre visível.
 * O valor mostrado aqui é uma prévia: o servidor recalcula tudo antes de gravar.
 */
type Status = { kind: 'aberta' | 'fechada' | 'pausada'; title: string; detail: string } | null;
const input = 'mt-1 block h-14 w-full rounded-xl border-0 px-4 text-[17px] ring-1 ring-stone-300 focus:ring-2 focus:ring-[var(--loja-destaque)] dark:ring-stone-700';
const radio = 'flex min-h-14 cursor-pointer items-center gap-3 rounded-xl px-4 ring-1 ring-stone-300 has-[:checked]:ring-2 has-[:checked]:ring-[var(--loja-destaque)] has-[:checked]:bg-stone-50 dark:ring-stone-700 dark:has-[:checked]:bg-stone-800';

export function Checkout({ store, colors, status, loyaltyUnit, marketingAvailable, couponsAvailable, customer }: { store: PublicStore; colors: { primary: string; onPrimary: string; accent: string; accentDark: string }; status: Status; loyaltyUnit: number | null; marketingAvailable: boolean; couponsAvailable: boolean; customer: { name: string; phone: string; email: string } }) {
  const router = useRouter();
  const cart = useCart(store.slug);
  const [key, setKey] = useState('');
  const [pending, start] = useTransition();
  const [loyalty, setLoyalty] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [coupon, setCoupon] = useState('');
  const [couponError, setCouponError] = useState('');
  const [quoted, setQuoted] = useState<{ code: string; discount: number; subtotal: number } | null>(null);
  const [checkingCoupon, checkCoupon] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const errRef = useRef<HTMLParagraphElement>(null);
  const [f, setF] = useState({
    name: customer.name, phone: customer.phone, fulfillment: (store.delivery ? 'entrega' : 'retirada') as 'entrega' | 'retirada', areaId: '', street: '', streetNumber: '', complement: '', reference: '',
    payment: (store.payments.pix ? 'pix' : store.payments.cash ? 'dinheiro' : 'cartao') as 'dinheiro' | 'cartao' | 'pix', needChange: false, changeFor: '', notes: '', pixNow: false, cpf: '',
  });
  const [location, setLocation] = useState<LatLng | null>(null);
  // Rascunho: tudo o que a pessoa escolheu e digitou continua aqui se ela sair (WhatsApp) e a página recarregar.
  const draftId = `finalizar:${store.slug}`;
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    const c = loadCustomer();
    const d = readDraft<{ f?: Partial<typeof f>; key?: string; coupon?: string; loyalty?: boolean; marketing?: boolean; location?: LatLng | null }>(draftId);
    const validArea = (x: unknown) => typeof x === 'string' && (x === '' || store.areas.some(a => a.id === x));
    setF(v => {
      const next = { ...v, ...Object.fromEntries(Object.entries(c).filter(([k, x]) => typeof x === 'string' && (k !== 'areaId' || validArea(x)))) };
      for (const [k, x] of Object.entries(d?.f ?? {})) {
        if (!(k in v) || typeof x !== typeof (v as Record<string, unknown>)[k] || (k === 'areaId' && !validArea(x))) continue;
        if (k === 'fulfillment' && !(x === 'entrega' ? store.delivery : store.pickup)) continue;
        (next as Record<string, unknown>)[k] = x;
      }
      return next;
    });
    setKey(typeof d?.key === 'string' && d.key ? d.key : crypto.randomUUID());
    if (typeof d?.coupon === 'string') setCoupon(d.coupon);
    if (typeof d?.loyalty === 'boolean') setLoyalty(d.loyalty);
    if (typeof d?.marketing === 'boolean') setMarketing(d.marketing);
    if (d?.location && typeof d.location.lat === 'number' && typeof d.location.lng === 'number') setLocation(d.location);
    setRestored(true);
  }, [store.areas, store.delivery, store.pickup, draftId]);
  useEffect(() => {
    if (restored) writeDraft(draftId, { f, key, coupon, loyalty, marketing, location });
  }, [restored, draftId, f, key, coupon, loyalty, marketing, location]);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF(x => ({ ...x, [k]: v }));

  // Modo mapa: a zona sai do ponto marcado (prévia; o servidor confere de novo).
  const byMap = store.deliveryMode === 'mapa';
  const zone = byMap && location ? findZone(store.areas, location, store.location) : null;
  const areaId = byMap ? zone?.id ?? '' : f.areaId;
  const totals = useMemo(() => priceCart(store, cart.lines, f.fulfillment, areaId || null), [store, cart.lines, f.fulfillment, areaId]);
  const subtotal = cart.lines.reduce((n, l) => { const r = priceSelection(store, l); return n + (r.ok ? r.value.lineCents : 0); }, 0);
  const area = store.areas.find(a => a.id === areaId);
  const fee = f.fulfillment === 'entrega' ? area?.feeCents ?? 0 : 0;
  const applied = quoted?.subtotal === subtotal && quoted.code === coupon.trim().toUpperCase() ? quoted : null;
  const total = subtotal + fee - (applied?.discount ?? 0);
  const canOrder = !status || status.kind === 'aberta';
  const payNow = store.pixOnline && f.payment === 'pix' && f.pixNow;

  function applyCoupon() {
    setCouponError('');
    setQuoted(null);
    checkCoupon(async () => {
      const result = await quoteCouponAction(store.slug, coupon, subtotal);
      if (result.ok) setQuoted({ ...result, subtotal });
      else setCouponError(result.error);
    });
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null); setFields({});
    if (byMap && f.fulfillment === 'entrega' && !location) { setError('Marque no mapa onde entregar: a taxa depende do local.'); return; }
    if (store.requireLocation && f.fulfillment === 'entrega' && !location) { setError('Envie sua localização (toque em "Usar minha localização" ou marque no mapa). A loja pede para o entregador chegar certinho.'); return; }
    if (byMap && f.fulfillment === 'entrega' && !zone) { setError('Este endereço está fora da área de entrega da loja. Confira o ponto no mapa ou escolha retirar.'); return; }
    if (!totals.ok) { setError(totals.error); return; }
    if (coupon.trim() && !applied) { setError('Confira o cupom ou remova o código antes de enviar.'); return; }
    start(async () => {
      const r = await placeOrderAction(store.slug, {
        idempotencyKey: key, expectedTotalCents: totals.value.totalCents - (applied?.discount ?? 0),
        coupon: applied?.code,
        items: cart.lines.map(({ key: _k, ...sel }) => ({ ...sel, notes: sel.notes ?? '' })),
        name: f.name, phone: f.phone.replace(/\D/g, ''), fulfillment: f.fulfillment, areaId: f.fulfillment === 'entrega' ? areaId || null : null,
        street: f.street, streetNumber: f.streetNumber, complement: f.complement, reference: f.reference,
        location: f.fulfillment === 'entrega' ? location : null,
        payment: f.payment, changeFor: f.payment === 'dinheiro' && f.needChange ? f.changeFor : '', notes: f.notes,
        marketingOptIn: marketingAvailable && marketing ? true : undefined,
        loyaltyOptIn: loyalty && loyaltyUnit ? true : undefined,
        pixOnline: payNow, cpf: payNow ? f.cpf.replace(/\D/g, '') : '',
      });
      if (r.ok) {
        saveCustomer({ name: f.name, phone: f.phone, areaId: byMap ? '' : f.areaId, street: f.street, streetNumber: f.streetNumber, complement: f.complement, reference: f.reference });
        saveLastOrder(store.slug, cart.lines);
        clearDraft(draftId);
        cart.clear();
        router.push(`/pedido/${r.token}?novo=1`);
        return;
      }
      setError(r.error); setFields(r.fields ?? {});
      if (r.refresh) { setQuoted(null); router.refresh(); }
      requestAnimationFrame(() => errRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
    });
  }

  const style = { '--loja-destaque': colors.accent, '--loja-destaque-noite': colors.accentDark } as React.CSSProperties;
  const err = (k: string) => fields[k] ? <p className="mt-1 font-medium text-red-700 dark:text-red-300">{fields[k]}</p> : null;

  if (cart.ready && cart.lines.length === 0) {
    return (
      <main style={style} className="loja-tema mx-auto min-h-dvh max-w-xl bg-stone-50 px-4 py-10 text-center text-[17px] dark:bg-ink">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/img/ilustracoes/carrinho-vazio.webp" alt="" className="mx-auto w-48" />
        <h1 className="mt-4 text-2xl font-bold">Seu carrinho está vazio</h1>
        <p className="mt-2 text-stone-600 dark:text-stone-400">Escolha os produtos no cardápio de {store.name}.</p>
        <Link href={`/loja/${store.slug}`} style={{ background: colors.primary, color: colors.onPrimary }} className="mt-6 inline-flex h-14 items-center justify-center rounded-2xl px-8 text-lg font-semibold">Ver o cardápio</Link>
      </main>
    );
  }

  return (
    <div style={style} className="loja-tema min-h-dvh bg-stone-50 text-[17px] text-stone-900 dark:bg-ink dark:text-stone-100">
      <header className="sticky top-0 z-10 border-b border-stone-200 bg-white dark:border-stone-800 dark:bg-graphite">
        <div className="mx-auto flex h-16 max-w-xl items-center gap-2 px-2">
          <Link href={`/loja/${store.slug}`} aria-label="Voltar ao cardápio" className="grid size-12 place-items-center rounded-full"><ArrowLeft className="size-6" aria-hidden /></Link>
          <div className="min-w-0"><h1 className="text-xl font-bold">Finalizar pedido</h1><p className="truncate text-sm text-stone-600 dark:text-stone-400">{store.name}</p></div>
        </div>
      </header>
      <form onSubmit={submit} className="mx-auto max-w-xl space-y-6 px-4 pb-40 pt-4" noValidate>
        {!canOrder && status && <p className="rounded-2xl bg-amber-100 dark:bg-amber-950/60 px-4 py-3 font-medium text-amber-950 dark:text-amber-100">{status.title}. {status.detail}. Você pode deixar o carrinho pronto e enviar quando a loja abrir.</p>}

        <section aria-labelledby="h-itens" className="rounded-2xl bg-white p-4 ring-1 ring-stone-200 dark:bg-graphite dark:ring-stone-800">
          <h2 id="h-itens" className="flex items-center gap-2 text-lg font-bold"><ShoppingBag className="size-5" aria-hidden />Seu pedido</h2>
          <ul className="mt-2 divide-y divide-stone-200 dark:divide-stone-800">
            {cart.lines.map(l => {
              const r = priceSelection(store, l);
              return (
                <li key={l.key} className="py-3" data-testid="item-carrinho">
                  {r.ok ? (
                    <>
                      <div className="flex justify-between gap-3"><p className="font-semibold">{r.value.name}{r.value.sizeName ? ` (${r.value.sizeName})` : ''}</p><p className="shrink-0 font-semibold">{formatCents(r.value.lineCents)}</p></div>
                      {r.value.options.length > 0 && <p className="text-[15px] text-stone-600 dark:text-stone-400">+ {r.value.options.map(o => o.optionName).join(', ')}</p>}
                      {r.value.notes && <p className="text-[15px] text-stone-600 dark:text-stone-400">Obs.: {r.value.notes}</p>}
                    </>
                  ) : <p className="font-medium text-red-700 dark:text-red-300">{r.error} Remova este item.</p>}
                  <div className="mt-2 flex items-center justify-between">
                    <div className="flex items-center rounded-xl ring-1 ring-stone-300 dark:ring-stone-700">
                      <button type="button" onClick={() => cart.setQty(l.key, l.quantity - 1)} aria-label="Diminuir" className="grid size-12 place-items-center"><Minus className="size-5" aria-hidden /></button>
                      <span className="w-8 text-center font-bold">{l.quantity}</span>
                      <button type="button" onClick={() => cart.setQty(l.key, Math.min(50, l.quantity + 1))} aria-label="Aumentar" className="grid size-12 place-items-center"><Plus className="size-5" aria-hidden /></button>
                    </div>
                    <button type="button" onClick={() => cart.remove(l.key)} className="flex h-12 items-center gap-1 rounded-xl px-3 text-red-700 dark:text-red-300"><Trash2 className="size-5" aria-hidden />Remover</button>
                  </div>
                </li>
              );
            })}
          </ul>
          <Link href={`/loja/${store.slug}`} className="mt-2 flex h-12 items-center justify-center rounded-xl font-medium ring-1 ring-stone-300 dark:ring-stone-700">+ Adicionar mais itens</Link>
        </section>

        <section aria-labelledby="h-voce" className="space-y-4 rounded-2xl bg-white p-4 ring-1 ring-stone-200 dark:bg-graphite dark:ring-stone-800">
          <h2 id="h-voce" className="text-lg font-bold">Seus dados</h2>
          <p className="text-sm text-stone-600 dark:text-stone-400" data-testid="conta-cliente">Pedindo com a conta {customer.email}. <a href={`/conta`} className="underline">Minha conta</a></p>
          <label className="block font-medium">Seu nome<input className={input} value={f.name} onChange={e => set('name', e.target.value)} autoComplete="name" maxLength={80} />{err('name')}</label>
          <label className="block font-medium">Seu WhatsApp (com DDD)<input className={input} value={f.phone} onChange={e => set('phone', e.target.value)} inputMode="tel" autoComplete="tel" placeholder="(11) 98888-7777" />{err('phone')}</label>
        </section>

        <section aria-labelledby="h-receber" className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-stone-200 dark:bg-graphite dark:ring-stone-800">
          <h2 id="h-receber" className="text-lg font-bold">Como quer receber?</h2>
          {store.delivery && store.areas.length > 0 && <label className={radio}><input type="radio" name="fulfillment" checked={f.fulfillment === 'entrega'} onChange={() => set('fulfillment', 'entrega')} className="size-6 accent-[var(--loja-destaque)]" /><Bike className="size-5" aria-hidden />Entrega</label>}
          {store.pickup && <label className={radio}><input type="radio" name="fulfillment" checked={f.fulfillment === 'retirada'} onChange={() => set('fulfillment', 'retirada')} className="size-6 accent-[var(--loja-destaque)]" /><ShoppingBag className="size-5" aria-hidden />Retirar na loja ({store.pickupEta} min)</label>}
          {f.fulfillment === 'entrega' && (
            <div className="space-y-4 pt-2">
              {byMap && (
                <div>
                  <p className="font-medium">Onde entregar? Marque no mapa</p>
                  <p className="text-[15px] text-stone-600 dark:text-stone-400">Use sua localização ou toque no mapa. A taxa depende da zona.</p>
                  <div className="mt-2"><MapPicker value={location} onChange={setLocation} center={store.location} zones={store.areas} label="Mapa para marcar o local da entrega" testId="mapa-entrega" /></div>
                  {location && (zone
                    ? <p role="status" data-testid="zona-entrega" className="mt-2 rounded-xl bg-emerald-50 px-4 py-3 font-medium text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">Zona {zone.name}: entrega {zone.feeCents ? formatCents(zone.feeCents) : 'grátis'} · {zone.etaMinutes} min{zone.minOrderCents ? ` · mínimo ${formatCents(zone.minOrderCents)}` : ''}</p>
                    : <p role="alert" data-testid="zona-entrega" className="mt-2 rounded-xl bg-red-50 px-4 py-3 font-medium text-red-800 dark:bg-red-950/40 dark:text-red-300">Fora da área de entrega. Confira o ponto ou escolha retirar na loja.</p>)}
                </div>
              )}
              {!byMap && <label className="block font-medium">Bairro
                <select className={input} value={f.areaId} onChange={e => set('areaId', e.target.value)}>
                  <option value="">Escolha o bairro</option>
                  {store.areas.map(a => <option key={a.id} value={a.id}>{a.name} – {a.feeCents ? formatCents(a.feeCents) : 'grátis'} · {a.etaMinutes} min</option>)}
                </select>{err('areaId')}
              </label>}
              {area && area.minOrderCents > 0 && (subtotal < area.minOrderCents
                ? <p data-testid="falta-minimo" className="rounded-xl bg-amber-50 px-4 py-3 text-[15px] font-medium text-amber-950 ring-1 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-100 dark:ring-amber-800">Faltam {formatCents(area.minOrderCents - subtotal)} para o pedido mínimo de {formatCents(area.minOrderCents)} em {area.name}. Adicione mais itens{store.pickup ? ' ou escolha retirar na loja' : ''}.</p>
                : <p className="text-[15px] text-stone-600 dark:text-stone-400">Pedido mínimo para {area.name}: {formatCents(area.minOrderCents)}.</p>)}
              {!byMap && <div className="rounded-xl bg-sky-50 p-3 ring-1 ring-sky-200 dark:bg-sky-950/40" data-testid="pedir-localizacao">
                <p className="font-medium">Envie sua localização {store.requireLocation ? <span className="font-normal text-stone-700 dark:text-stone-300">(obrigatória)</span> : <span className="font-normal text-stone-600 dark:text-stone-400">(ajuda muito o entregador)</span>}</p>
                <p className="text-[15px] text-stone-700 dark:text-stone-300">Toque em &quot;Usar minha localização&quot; ou no mapa. O entregador recebe o ponto certinho e chega mais rápido.</p>
                <div className="mt-2"><MapPicker value={location} onChange={setLocation} center={store.location} label="Mapa para marcar o local da entrega" testId="mapa-entrega" /></div>
                {location && <p role="status" className="mt-2 font-medium text-emerald-800 dark:text-emerald-300" data-testid="localizacao-ok">Localização marcada. Obrigado!</p>}
              </div>}
              <label className="block font-medium">Rua<input className={input} value={f.street} onChange={e => set('street', e.target.value)} autoComplete="address-line1" maxLength={160} />{err('street')}</label>
              <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3">
                <label className="block font-medium">Número<input className={input} value={f.streetNumber} onChange={e => set('streetNumber', e.target.value)} maxLength={20} />{err('streetNumber')}</label>
                <label className="block font-medium">Complemento<input className={input} value={f.complement} onChange={e => set('complement', e.target.value)} placeholder="Apto, bloco" maxLength={80} /></label>
              </div>
              <label className="block font-medium">Ponto de referência<input className={input} value={f.reference} onChange={e => set('reference', e.target.value)} placeholder="Ex.: portão azul, perto da padaria" maxLength={120} />
                <span className="mt-1 block text-sm font-normal text-stone-500 dark:text-stone-400">Dica: uma referência ajuda o entregador a chegar mais rápido.</span></label>
            </div>
          )}
        </section>

        <section aria-labelledby="h-pagar" className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-stone-200 dark:bg-graphite dark:ring-stone-800">
          <h2 id="h-pagar" className="text-lg font-bold">Como vai pagar?</h2>
          <p className="text-[15px] text-stone-600 dark:text-stone-400">{store.pixOnline ? 'Pague agora pelo Pix ou na ' : 'O pagamento é feito na '}{f.fulfillment === 'entrega' ? 'entrega' : 'retirada'}.</p>
          {store.pixOnline && <label className={radio}><input type="radio" name="payment" data-testid="pix-agora" checked={payNow} onChange={() => setF(x => ({ ...x, payment: 'pix', pixNow: true }))} className="size-6 accent-[var(--loja-destaque)]" /><QrCode className="size-5" aria-hidden />Pix agora pelo celular</label>}
          {payNow && (
            <label className="block font-medium">CPF de quem vai pagar<input className={input} value={f.cpf} onChange={e => set('cpf', e.target.value)} inputMode="numeric" autoComplete="off" placeholder="000.000.000-00" maxLength={14} />{err('cpf')}
              <span className="mt-1 block text-[15px] font-normal text-stone-600 dark:text-stone-400">O banco pede o CPF para gerar o Pix. Ele vai só para o banco, não fica guardado na loja. Você tem {PIX_MINUTES} minutos para pagar.</span></label>
          )}
          {store.payments.pix && <label className={radio}><input type="radio" name="payment" checked={f.payment === 'pix' && !payNow} onChange={() => setF(x => ({ ...x, payment: 'pix', pixNow: false }))} className="size-6 accent-[var(--loja-destaque)]" />{store.pixOnline ? `Pix na ${f.fulfillment === 'entrega' ? 'entrega' : 'retirada'}` : 'Pix'}</label>}
          {store.payments.cash && <label className={radio}><input type="radio" name="payment" checked={f.payment === 'dinheiro'} onChange={() => set('payment', 'dinheiro')} className="size-6 accent-[var(--loja-destaque)]" />Dinheiro</label>}
          {store.payments.card && <label className={radio}><input type="radio" name="payment" checked={f.payment === 'cartao'} onChange={() => set('payment', 'cartao')} className="size-6 accent-[var(--loja-destaque)]" />Cartão (maquininha)</label>}
          {f.payment === 'dinheiro' && (
            <div className="space-y-3 pt-1">
              <label className="flex min-h-12 items-center gap-3"><input type="checkbox" checked={f.needChange} onChange={e => set('needChange', e.target.checked)} className="size-6 accent-[var(--loja-destaque)]" />Vou precisar de troco</label>
              {f.needChange && <label className="block font-medium">Troco para quanto?<input className={input} value={f.changeFor} onChange={e => set('changeFor', e.target.value)} inputMode="decimal" placeholder="Ex.: 100,00" />{err('changeFor')}
                {(() => { const c = parseMoney(f.changeFor); return c && c >= total ? <span className="mt-1 block font-normal text-stone-600 dark:text-stone-400">Troco: {formatCents(c - total)}</span> : null; })()}</label>}
            </div>
          )}
          <label className="block pt-2 font-medium">Observações do pedido (opcional)<textarea value={f.notes} onChange={e => set('notes', e.target.value)} maxLength={280} rows={2} className="mt-1 block w-full rounded-xl border-0 px-4 py-3 ring-1 ring-stone-300 dark:ring-stone-700" /></label>
        </section>

        {loyaltyUnit && <label className="flex items-start gap-3 rounded-2xl bg-white p-4 ring-1 ring-stone-200 dark:bg-graphite dark:ring-stone-800">
          <input type="checkbox" className="mt-1 size-5 accent-[var(--loja-destaque)]" checked={loyalty} onChange={e => setLoyalty(e.target.checked)} />
          <span>Quero registrar pontos nesta compra.<span className="block text-sm text-stone-600 dark:text-stone-400">1 ponto a cada {formatCents(loyaltyUnit)} em produtos, depois da conclusão do pedido.</span></span>
        </label>}
        {marketingAvailable && <label className="flex items-start gap-3 rounded-2xl bg-white p-4 ring-1 ring-stone-200 dark:bg-graphite dark:ring-stone-800">
          <input type="checkbox" className="mt-1 size-5 accent-[var(--loja-destaque)]" checked={marketing} onChange={event => setMarketing(event.target.checked)} />
          <span>Quero solicitar ofertas desta loja pelo WhatsApp.<span className="block text-sm text-stone-600 dark:text-stone-400">Você confirma pelo seu WhatsApp depois de enviar o pedido.</span></span>
        </label>}
        {couponsAvailable && <section className="rounded-2xl bg-white p-4 ring-1 ring-stone-200 dark:bg-graphite dark:ring-stone-800" aria-label="Cupom">
          <label className="block font-medium">Cupom de desconto
            <input className={input} value={coupon} onChange={event => { setCoupon(event.target.value); setCouponError(''); }} maxLength={24} autoComplete="off" />
          </label>
          <button type="button" className="action-motion mt-2 min-h-11 font-semibold underline" onClick={applyCoupon} disabled={!coupon.trim() || checkingCoupon}>
            {checkingCoupon ? 'Conferindo…' : 'Aplicar cupom'}
          </button>
          {couponError && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{couponError}</p>}
          {applied && <p role="status" className="feedback-in text-sm text-emerald-800 dark:text-emerald-300">Cupom aplicado.</p>}
          {quoted && !applied && <p className="text-sm text-stone-600 dark:text-stone-400">Confira o cupom novamente após alterar a compra.</p>}
        </section>}
        <section aria-label="Resumo" className="space-y-1 rounded-2xl bg-white p-4 ring-1 ring-stone-200 dark:bg-graphite dark:ring-stone-800">
          <p className="flex justify-between"><span>Produtos</span><span>{formatCents(subtotal)}</span></p>
          {f.fulfillment === 'entrega' && <p className="flex justify-between"><span>Entrega{area ? ` (${area.name})` : ''}</span><span>{area ? (fee ? formatCents(fee) : 'grátis') : '—'}</span></p>}
          {applied && <p className="flex justify-between text-emerald-800 dark:text-emerald-300"><span>Desconto</span><span>− {formatCents(applied.discount)}</span></p>}
          <p className="flex justify-between pt-1 text-xl font-bold"><span>Total</span><span data-testid="total">{formatCents(total)}</span></p>
          <p className="pt-2 text-sm text-stone-500 dark:text-stone-400">Confira tudo antes de enviar. O pedido chega na hora para a loja e você acompanha cada etapa na próxima tela.</p>
        </section>
      </form>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-stone-200 bg-white/95 px-4 py-3 backdrop-blur dark:border-stone-800 dark:bg-ink/95">
        <div className="mx-auto max-w-xl space-y-2">
          {error && <p ref={errRef} role="alert" className="rounded-xl bg-red-50 px-4 py-2 font-medium text-red-800 dark:bg-red-950/40 dark:text-red-300">{error}</p>}
          <button type="button" onClick={e => submit(e as unknown as React.FormEvent)} disabled={pending || checkingCoupon || !key || !canOrder}
            style={{ background: colors.primary, color: colors.onPrimary }} className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl text-lg font-semibold disabled:opacity-60">
            {pending ? (payNow ? 'Gerando o Pix…' : 'Enviando…') : `${payNow ? 'Pagar com Pix' : 'Enviar pedido'} · ${formatCents(total)}`}
          </button>
        </div>
      </div>
    </div>
  );
}
