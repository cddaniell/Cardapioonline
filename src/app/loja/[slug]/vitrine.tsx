'use client';
import { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Bike, Clock, AtSign, CreditCard, MapPin, MessageCircle, Search, ShieldCheck, ShoppingBag, Store, X } from 'lucide-react';
import type { PublicCategory, PublicProduct, PublicStore } from '@/server/storefront/service';
import { priceSelection } from '@/lib/cart';
import { ProductSheet } from './product-sheet';
import { useCart } from './cart';
import { formatCents } from '@/lib/money';
import { fold, whatsappLink } from '@/lib/text';
import { WEEKDAYS } from '@/lib/hours';

/**
 * Vitrine do cliente: letras grandes, botões de pelo menos 44 px, uma coluna no celular.
 * Pensada para quem tem pouca intimidade com o celular: sem menus escondidos, tudo à vista.
 */
type Colors = { primary: string; onPrimary: string; accent: string; header: string; onHeader: string };
type Status = { kind: 'aberta' | 'fechada' | 'pausada'; title: string; detail: string } | null;

const priceLabel = (p: PublicProduct) => p.sizes.length
  ? `a partir de ${formatCents(Math.min(...p.sizes.map(s => s.priceCents)))}`
  : formatCents(p.priceCents);

export function Vitrine({ store, colors, status }: { store: PublicStore; colors: Colors; status: Status }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<{ product: PublicProduct; category: PublicCategory } | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const cart = useCart(store.slug);
  const cartCount = cart.lines.reduce((n, l) => n + l.quantity, 0);
  const cartTotal = cart.lines.reduce((n, l) => { const r = priceSelection(store, l); return n + (r.ok ? r.value.lineCents : 0); }, 0);
  // Sem horário cadastrado (status null) a loja recebe pedidos; fechada ou pausada, não.
  const canOrder = !store.preview && !store.demo && (!status || status.kind === 'aberta');
  const closedReason = store.preview ? 'Prévia: os pedidos começam quando o cardápio for publicado.'
    : store.demo ? 'Cardápio de demonstração: ele não recebe pedidos.'
    : status?.kind === 'pausada' ? 'A loja pausou os pedidos agora. Tente daqui a pouco.'
    : status?.kind === 'fechada' ? `A loja está fechada agora. ${status.detail}.` : null;
  const dialog = useRef<HTMLDialogElement>(null);
  const style = { '--loja': colors.primary, '--loja-texto': colors.onPrimary, '--loja-destaque': colors.accent } as React.CSSProperties;

  const term = fold(q);
  const categories = useMemo(() => term
    ? store.categories.map(c => ({ ...c, products: c.products.filter(p => fold(`${p.name} ${p.description}`).includes(term) || fold(c.name).includes(term)) })).filter(c => c.products.length)
    : store.categories, [store.categories, term]);
  const featured = term ? [] : store.categories.flatMap(c => c.products.filter(p => p.featured && p.available));
  const minFee = store.areas.length ? Math.min(...store.areas.map(a => a.feeCents)) : null;
  const etas = store.areas.map(a => a.etaMinutes);

  function show(p: PublicProduct) {
    const category = store.categories.find(c => c.products.some(x => x.id === p.id))!;
    setOpen({ product: p, category }); dialog.current?.showModal();
  }
  function hide() { dialog.current?.close(); }

  const statusTone = status?.kind === 'aberta' ? 'bg-emerald-600 text-white' : status?.kind === 'pausada' ? 'bg-amber-400 text-stone-950' : 'bg-stone-800 text-white';

  return (
    <div style={style} className="min-h-dvh bg-stone-50 text-[17px] text-stone-900">
      {store.preview && <p className="bg-amber-400 px-4 py-2 text-center text-sm text-stone-950">Prévia: este cardápio ainda não está publicado. Só você e sua equipe podem vê-lo.</p>}
      {store.demo && <p data-testid="aviso-demonstracao" className="bg-sky-700 px-4 py-2 text-center text-sm text-white">Cardápio de demonstração: veja como fica a sua loja. Ele não recebe pedidos. <Link href="/cadastro" className="font-semibold underline">Criar o meu cardápio</Link></p>}

      <header style={{ background: colors.header, color: colors.onHeader }}>
        <div className="relative mx-auto max-w-3xl">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={store.coverUrl ?? '/img/ilustracoes/capa-padrao.webp'} alt="" className="aspect-[8/3] w-full object-cover sm:rounded-b-2xl" />
        </div>
        <div className="mx-auto flex max-w-3xl items-end gap-4 px-4 pb-5">
          <div className="-mt-10 size-20 shrink-0 overflow-hidden rounded-2xl bg-white shadow-lg ring-4 ring-white">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {store.logoUrl ? <img src={store.logoUrl} alt={`Logo ${store.name}`} className="size-full object-cover" />
              : <span aria-hidden style={{ background: colors.primary, color: colors.onPrimary }} className="grid size-full place-items-center text-3xl font-bold">{store.name[0]}</span>}
          </div>
          <div className="min-w-0 pt-3">
            <h1 className="text-2xl font-bold leading-tight">{store.name}</h1>
            <p className="opacity-85">{store.segment}{store.city ? ` · ${store.city}` : ''}</p>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 pb-28">
        {status && (
          <div role="status" data-testid="situacao-loja" className={`mt-4 flex items-center gap-3 rounded-2xl px-4 py-3 ${statusTone}`}>
            <Clock className="size-6 shrink-0" aria-hidden />
            <div><p className="text-lg font-bold">{status.title}</p><p className="text-sm opacity-90">{status.detail}</p></div>
          </div>
        )}

        <ul className="mt-4 flex flex-wrap gap-2 text-sm">
          {store.delivery && store.areas.length > 0 && (
            <li className="flex items-center gap-1.5 rounded-full bg-white px-3 py-2 ring-1 ring-stone-200"><Bike className="size-4" aria-hidden />
              Entrega {minFee === 0 ? (store.deliveryMode === 'mapa' ? 'grátis em algumas zonas' : 'grátis em alguns bairros') : `a partir de ${formatCents(minFee!)}`} · {Math.min(...etas)}–{Math.max(...etas)} min</li>
          )}
          {store.pickup && <li className="flex items-center gap-1.5 rounded-full bg-white px-3 py-2 ring-1 ring-stone-200"><ShoppingBag className="size-4" aria-hidden />Retirada em {store.pickupEta} min</li>}
        </ul>
        {store.description && <p className="mt-3 text-stone-700">{store.description}</p>}

        {store.categories.length > 0 ? (
          <>
            <div className="sticky top-0 z-10 -mx-4 mt-4 bg-stone-50/95 px-4 pb-2 pt-3 backdrop-blur">
              <label className="relative block">
                <span className="sr-only">Buscar no cardápio</span>
                <Search className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-stone-500" aria-hidden />
                <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar no cardápio"
                  className="h-12 w-full rounded-xl border-0 bg-white pl-11 pr-4 text-[17px] ring-1 ring-stone-300 focus:ring-2 focus:ring-[var(--loja-destaque)]" />
              </label>
              {!term && (
                <nav aria-label="Categorias" className="mt-2 flex gap-2 overflow-x-auto pb-1">
                  {store.categories.map(c => (
                    <a key={c.id} href={`#cat-${c.id}`} className="flex h-11 shrink-0 items-center rounded-full bg-white px-4 font-medium ring-1 ring-stone-300 hover:ring-[var(--loja-destaque)]">{c.name}</a>
                  ))}
                </nav>
              )}
            </div>

            {featured.length > 0 && (
              <section aria-labelledby="destaques" className="mt-4">
                <h2 id="destaques" className="text-xl font-bold">Destaques</h2>
                <div className="mt-3 flex gap-3 overflow-x-auto pb-2">
                  {featured.map(p => (
                    <button key={p.id} onClick={() => show(p)} className="w-40 shrink-0 overflow-hidden rounded-2xl bg-white text-left shadow-sm ring-1 ring-stone-200">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {p.imageUrl && <img src={p.imageUrl} alt="" className="aspect-square w-full object-cover" />}
                      <span className="block p-3"><span className="line-clamp-2 font-semibold">{p.name}</span><span className="mt-1 block font-bold text-[var(--loja-destaque)]">{priceLabel(p)}{p.compareAtCents && <s className="ml-2 text-sm font-normal text-stone-500">{formatCents(p.compareAtCents)}</s>}</span></span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {term && categories.length === 0 && (
              <div className="mt-8 text-center">
                <p className="text-lg font-semibold">Nada encontrado para “{q}”.</p>
                <button onClick={() => setQ('')} className="mt-3 h-12 rounded-xl bg-white px-5 font-medium ring-1 ring-stone-300">Limpar busca</button>
              </div>
            )}

            {categories.map(c => (
              <section key={c.id} id={`cat-${c.id}`} aria-labelledby={`h-${c.id}`} className="scroll-mt-36 pt-6">
                <h2 id={`h-${c.id}`} className="text-xl font-bold">{c.name}</h2>
                {c.description && <p className="text-stone-600">{c.description}</p>}
                {c.kind === 'pizza' && c.maxFlavors > 1 && (
                  <p className="mt-1 text-sm text-stone-600">Monte com até {c.maxFlavors} sabores. Cobra-se {store.pizzaRule === 'maior' ? 'o valor do sabor mais caro' : 'a média dos sabores'}.</p>
                )}
                <ul className="mt-3 space-y-3">
                  {c.products.map(p => (
                    <li key={p.id}>
                      <button onClick={() => show(p)} aria-label={`${p.name}, ${priceLabel(p)}${p.available ? '' : ', esgotado'}`}
                        className={`flex w-full gap-3 rounded-2xl bg-white p-3 text-left shadow-sm ring-1 ring-stone-200 ${p.available ? '' : 'opacity-60'}`}>
                        <span className="min-w-0 flex-1">
                          <span className="block font-semibold">{p.name}</span>
                          {p.description && <span className="mt-0.5 line-clamp-2 block text-[15px] text-stone-600">{p.description}</span>}
                          <span className="mt-2 flex flex-wrap items-center gap-2">
                            <span className="font-bold text-[var(--loja-destaque)]">{priceLabel(p)}</span>
                            {p.compareAtCents && <s className="text-sm text-stone-500" aria-label={`antes ${formatCents(p.compareAtCents)}`}>{formatCents(p.compareAtCents)}</s>}
                            {p.compareAtCents && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-sm font-semibold text-emerald-800">-{Math.round((1 - p.priceCents / p.compareAtCents) * 100)}%</span>}
                            {p.combo && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-sm font-semibold text-amber-900">Combo</span>}
                            {!p.available && <span className="rounded-full bg-stone-200 px-2 py-0.5 text-sm font-medium text-stone-700">Esgotado</span>}
                          </span>
                        </span>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {p.imageUrl && <img src={p.imageUrl} alt="" loading="lazy" className="size-24 shrink-0 rounded-xl object-cover" />}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </>
        ) : (
          <div className="mt-6 rounded-2xl bg-white p-6 text-center ring-1 ring-stone-200">
            <p className="font-semibold">O cardápio desta loja está sendo preparado.</p>
            <p className="mt-1 text-stone-600">Enquanto isso, fale direto com o estabelecimento.</p>
          </div>
        )}

        <StoreInfo store={store} />
      </main>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-stone-200 bg-white/95 px-4 py-3 backdrop-blur">
        {added && <p role="status" className="mx-auto mb-2 max-w-3xl rounded-xl bg-emerald-600 px-4 py-2 text-center font-medium text-white">{added}</p>}
        {cartCount > 0 ? (
          <Link href={`/loja/${store.slug}/finalizar`} style={{ background: colors.primary, color: colors.onPrimary }}
            className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-2 rounded-2xl px-5 text-lg font-semibold">
            <span className="flex items-center gap-2"><ShoppingBag className="size-6" aria-hidden />Ver carrinho ({cartCount})</span>
            <span>{formatCents(cartTotal)}</span>
          </Link>
        ) : store.whatsapp ? (
          <a href={whatsappLink(store.whatsapp, `Olá, ${store.name}! Tenho uma dúvida sobre o cardápio.`)} target="_blank" rel="noopener noreferrer"
            className="mx-auto flex h-14 max-w-3xl items-center justify-center gap-2 rounded-2xl text-lg font-semibold ring-1 ring-stone-300">
            <MessageCircle className="size-6" aria-hidden />Falar com a loja no WhatsApp
          </a>
        ) : null}
      </div>

      <dialog ref={dialog} onClose={() => setOpen(null)} aria-labelledby="produto-nome"
        className="m-0 mt-auto max-h-[92dvh] w-full max-w-none rounded-t-3xl p-0 backdrop:bg-black/50 sm:m-auto sm:max-w-lg sm:rounded-3xl">
        {open && (
          <div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {open.product.imageLargeUrl && <img src={open.product.imageLargeUrl} alt={open.product.name} className="max-h-72 w-full object-cover" />}
            <button onClick={hide} aria-label="Fechar" className="absolute right-3 top-3 grid size-12 place-items-center rounded-full bg-white/95 text-stone-900 shadow-md"><X className="size-6" aria-hidden /></button>
            <ProductSheet key={open.product.id} store={store} product={open.product} category={open.category} colors={colors}
              canOrder={canOrder} closedReason={closedReason} onClose={hide}
              onAdd={sel => { cart.add(sel); hide(); setAdded(`${open.product.name} foi para o carrinho.`); setTimeout(() => setAdded(null), 2500); }} />
          </div>
        )}
      </dialog>
    </div>
  );
}

function StoreInfo({ store }: { store: PublicStore }) {
  const byDay = WEEKDAYS.map((name, d) => ({ name, shifts: store.weekly.filter(s => s.weekday === d) }));
  const pays = [store.payments.cash && 'Dinheiro', store.payments.card && 'Cartão', store.payments.pix && 'Pix'].filter(Boolean).join(' · ');
  return (
    <section aria-labelledby="sobre" className="mt-10 space-y-4 rounded-2xl bg-white p-5 ring-1 ring-stone-200">
      <h2 id="sobre" className="text-xl font-bold">Sobre a loja</h2>
      {store.weekly.length > 0 && (
        <div>
          <h3 className="flex items-center gap-2 font-semibold"><Clock className="size-5" aria-hidden />Horários</h3>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            {byDay.map(d => (
              <div key={d.name} className="contents"><dt className="text-stone-600">{d.name}</dt>
                <dd>{d.shifts.length ? d.shifts.map(s => `${s.opens} às ${s.closes}`).join(' e ') : 'Fechado'}</dd></div>
            ))}
          </dl>
        </div>
      )}
      {store.delivery && store.areas.length > 0 && (
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center gap-2 font-semibold"><Bike className="size-5" aria-hidden />{store.deliveryMode === 'mapa' ? 'Zonas de entrega e taxas' : 'Bairros atendidos e taxas'} ({store.areas.length})</summary>
          <ul className="mt-2 divide-y divide-stone-200">
            {store.areas.map(a => (
              <li key={a.name} className="flex flex-wrap justify-between gap-x-3 py-2">
                <span>{a.name}</span>
                <span className="text-stone-700">{a.feeCents ? formatCents(a.feeCents) : 'Grátis'} · {a.etaMinutes} min{a.minOrderCents ? ` · mínimo ${formatCents(a.minOrderCents)}` : ''}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {pays && <p className="flex items-center gap-2"><CreditCard className="size-5 shrink-0" aria-hidden /><span><strong>Pagamento:</strong> {pays} (na entrega ou retirada)</span></p>}
      {store.address && <p className="flex items-center gap-2"><MapPin className="size-5 shrink-0" aria-hidden />{store.address}{store.city ? `, ${store.city}` : ''}{store.state ? ` – ${store.state}` : ''}</p>}
      {store.location && <a href={`https://www.google.com/maps/search/?api=1&query=${store.location.lat},${store.location.lng}`} target="_blank" rel="noopener noreferrer" data-testid="como-chegar" className="flex items-center gap-2 font-medium underline"><MapPin className="size-5 shrink-0" aria-hidden />Como chegar (ver no mapa)</a>}
      {store.pickup && !store.delivery && <p className="flex items-center gap-2"><Store className="size-5 shrink-0" aria-hidden />Somente retirada no local.</p>}
      {store.instagram && <a href={`https://instagram.com/${store.instagram}`} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center gap-2 font-medium underline"><AtSign className="size-5" aria-hidden />@{store.instagram}</a>}
      {!store.preview && !store.demo && <Link href={`/loja/${store.slug}/privacidade`} className="flex min-h-11 items-center gap-2 text-sm text-stone-600 underline"><ShieldCheck className="size-5" aria-hidden />Seus dados e privacidade</Link>}
    </section>
  );
}
