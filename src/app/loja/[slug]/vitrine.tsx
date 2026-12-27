'use client';
import { RollingNumber } from '@/components/rolling-number';
import { ClientThemeToggle } from '@/components/light-page';
import { PIZZA_RULES } from '@/lib/cart';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AtSign, Bike, Check, ChevronRight, Clock, CreditCard, Info, Lightbulb, MapPin, MessageCircle, Minus, Plus, Search, ShieldCheck,
  RotateCcw, ShoppingBag, Sparkles, Star, Store, UtensilsCrossed, X,
} from 'lucide-react';
import type { PublicCategory, PublicProduct, PublicStore } from '@/server/storefront/service';
import { priceSelection } from '@/lib/cart';
import { ProductSheet } from './product-sheet';
import { loadLastOrder, useCart } from './cart';
import type { CartSelection } from '@/lib/cart';
import { formatCents } from '@/lib/money';
import { fold, whatsappLink } from '@/lib/text';
import { WEEKDAYS } from '@/lib/hours';

/**
 * Vitrine do cliente: letras grandes, botões de pelo menos 44 px, uma coluna no celular.
 * Pensada para quem tem pouca intimidade com o celular: sem menus escondidos, tudo à vista.
 * Produto simples (sem tamanho nem escolha) entra no carrinho com um toque no "+".
 */
type Colors = { primary: string; onPrimary: string; accent: string; accentDark: string; header: string; onHeader: string };
type Status = { kind: 'aberta' | 'fechada' | 'pausada'; title: string; detail: string } | null;

const priceLabel = (p: PublicProduct) => p.sizes.length
  ? `a partir de ${formatCents(Math.min(...p.sizes.map(s => s.priceCents)))}`
  : formatCents(p.priceCents);
const discount = (p: PublicProduct) => p.compareAtCents ? Math.round((1 - p.priceCents / p.compareAtCents) * 100) : 0;
/** Sem tamanho, sem escolha e sem meio a meio: dá para pôr no carrinho direto. */
const isSimple = (p: PublicProduct, c: PublicCategory) => p.available && !p.sizes.length && !p.groups.length && !(c.kind === 'pizza' && c.maxFlavors > 1);
const TIP_KEY = 'dica-como-pedir:v1';

export function Vitrine({ store, colors, status }: { store: PublicStore; colors: Colors; status: Status }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<{ product: PublicProduct; category: PublicCategory } | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const [active, setActive] = useState<string | null>(store.categories[0]?.id ?? null);
  const [showTip, setShowTip] = useState(false);
  const cart = useCart(store.slug);
  const cartCount = cart.lines.reduce((n, l) => n + l.quantity, 0);
  const cartTotal = cart.lines.reduce((n, l) => { const r = priceSelection(store, l); return n + (r.ok ? r.value.lineCents : 0); }, 0);
  const inCart = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of cart.lines) m.set(l.productId, (m.get(l.productId) ?? 0) + l.quantity);
    return m;
  }, [cart.lines]);
  // "Peça de novo": último pedido deste aparelho, só com o que ainda está à venda e com o preço de hoje.
  const [last, setLast] = useState<CartSelection[]>([]);
  useEffect(() => { setLast(loadLastOrder(store.slug)); }, [store.slug]);
  const again = useMemo(() => {
    const byId = new Map(store.categories.flatMap(c => c.products).map(p => [p.id, p]));
    const items = last.flatMap(l => {
      const p = byId.get(l.productId); const r = priceSelection(store, l);
      if (!p || !p.available || !r.ok) return [];
      const size = l.sizeId ? p.sizes.find(z => z.id === l.sizeId)?.name : null;
      return [{ sel: l, label: `${l.quantity}× ${p.name}${size ? ` ${size}` : ''}`, cents: r.value.lineCents }];
    });
    return { items, total: items.reduce((n, i) => n + i.cents, 0), missing: last.length - items.length };
  }, [last, store]);
  // Sem horário cadastrado (status null) a loja recebe pedidos; fechada ou pausada, não.
  const canOrder = !store.preview && !store.demo && (!status || status.kind === 'aberta');
  const closedReason = store.preview ? 'Prévia: os pedidos começam quando o cardápio for publicado.'
    : store.demo ? 'Cardápio de demonstração: ele não recebe pedidos.'
    : status?.kind === 'pausada' ? 'A loja pausou os pedidos agora. Tente daqui a pouco.'
    : status?.kind === 'fechada' ? `A loja está fechada agora. ${status.detail}.` : null;
  const dialog = useRef<HTMLDialogElement>(null);
  const nav = useRef<HTMLElement>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const style = { '--loja': colors.primary, '--loja-texto': colors.onPrimary, '--loja-destaque': colors.accent, '--loja-destaque-noite': colors.accentDark } as React.CSSProperties;

  const term = fold(q);
  const categories = useMemo(() => term
    ? store.categories.map(c => ({ ...c, products: c.products.filter(p => fold(`${p.name} ${p.description}`).includes(term) || fold(c.name).includes(term)) })).filter(c => c.products.length)
    : store.categories, [store.categories, term]);
  const featured = term ? [] : store.categories.flatMap(c => c.products.filter(p => p.featured && p.available));
  const promos = store.categories.flatMap(c => c.products).filter(p => p.available && p.compareAtCents).length;
  const fees = store.areas.map(a => a.feeCents);
  const minFee = fees.length ? Math.min(...fees) : null;
  const etas = store.areas.map(a => a.etaMinutes);
  const minOrders = store.areas.map(a => a.minOrderCents);
  const minOrder = minOrders.length && minOrders.every(m => m > 0) ? Math.min(...minOrders) : 0;
  const pays = [store.payments.pix && 'Pix', store.payments.card && 'Cartão', store.payments.cash && 'Dinheiro'].filter(Boolean) as string[];

  // Dica de "como pedir" só na primeira visita; some quando a pessoa fecha ou põe algo no carrinho.
  useEffect(() => { try { if (!localStorage.getItem(TIP_KEY)) setShowTip(true); } catch { /* sem armazenamento: sem dica */ } }, []);
  function hideTip() { setShowTip(false); try { localStorage.setItem(TIP_KEY, '1'); } catch { /* ignora */ } }

  // Categoria em destaque no menu acompanha a rolagem.
  useEffect(() => {
    if (term) return;
    const els = store.categories.map(c => document.getElementById(`cat-${c.id}`)).filter(Boolean) as HTMLElement[];
    const io = new IntersectionObserver(entries => {
      const top = entries.filter(e => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (top) setActive(top.target.id.slice(4));
    }, { rootMargin: '-160px 0px -55% 0px' });
    els.forEach(e => io.observe(e));
    return () => io.disconnect();
  }, [store.categories, term]);
  useEffect(() => {
    const chip = nav.current?.querySelector<HTMLElement>(`[data-cat="${active}"]`);
    if (chip && nav.current) nav.current.scrollTo({ left: chip.offsetLeft - 16, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }, [active]);

  function show(p: PublicProduct) {
    const category = store.categories.find(c => c.products.some(x => x.id === p.id))!;
    setOpen({ product: p, category }); dialog.current?.showModal();
  }
  function hide() { dialog.current?.close(); }
  function toast(msg: string) {
    setAdded(msg); clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setAdded(null), 2500);
  }
  function quickAdd(p: PublicProduct) {
    if (!canOrder) return show(p);
    const first = !inCart.get(p.id);
    cart.bump(p.id, 1);
    hideTip(); if (first) toast(`${p.name} foi para o carrinho.`);
  }
  function quickRemove(p: PublicProduct) {
    cart.bump(p.id, -1);
  }

  const dot = status?.kind === 'aberta' ? 'bg-emerald-500' : status?.kind === 'pausada' ? 'bg-amber-400' : 'bg-stone-400';
  const statusBox = status?.kind === 'aberta' ? 'bg-emerald-50 text-emerald-950 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-100 dark:ring-emerald-800'
    : status?.kind === 'pausada' ? 'bg-amber-50 text-amber-950 ring-amber-300 dark:bg-amber-950/40 dark:text-amber-100 dark:ring-amber-800' : 'bg-stone-100 text-stone-900 ring-stone-300 dark:bg-stone-800 dark:text-stone-100 dark:ring-stone-700';
  const cover = store.coverUrl ?? '/img/ilustracoes/capa-padrao.webp';

  return (
    <div style={style} className="loja-tema min-h-dvh bg-stone-50 text-[17px] text-stone-900 dark:bg-ink dark:text-stone-100">
      {store.preview && <p className="bg-amber-400 px-4 py-2 text-center text-sm text-stone-950">Prévia: este cardápio ainda não está publicado. Só você e sua equipe podem vê-lo.</p>}
      {store.demo && <p data-testid="aviso-demonstracao" className="bg-sky-700 px-4 py-2 text-center text-sm text-white">Cardápio de demonstração: veja como fica a sua loja. Ele não recebe pedidos. <Link href="/cadastro" className="font-semibold underline">Criar o meu cardápio</Link></p>}

      <header data-testid="topo-loja" style={{ background: colors.header, color: colors.onHeader }} className="relative overflow-hidden">
        <ClientThemeToggle className="absolute right-3 top-3 z-20" />
        {/* A imagem cobre o topo todo. A capa enviada pela loja aparece inteira, sem corte (pode ter texto), e a mesma
            imagem desfocada preenche o resto. A capa padrão não tem texto: preenche o topo nítida. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={cover} alt="" className={`absolute inset-0 size-full scale-150 object-cover blur-3xl ${store.coverUrl ? '' : 'hidden sm:block'}`} />
        {store.coverUrl
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={cover} alt="" data-testid="capa-loja" className="relative mx-auto aspect-[8/3] w-full max-w-3xl object-cover [mask-image:linear-gradient(to_bottom,#000_88%,transparent)]" />
          // eslint-disable-next-line @next/next/no-img-element
          : <img src={cover} alt="" data-testid="capa-loja" className="absolute inset-y-0 left-1/2 h-full w-full max-w-3xl -translate-x-1/2 object-cover" />}
        <div className={`relative mx-auto flex max-w-3xl items-end gap-3 px-4 pb-4 ${store.coverUrl ? '-mt-5' : 'min-h-60 pt-28 sm:min-h-72'}`}>
          <div data-testid="logo-loja" className="size-24 shrink-0 overflow-hidden rounded-3xl bg-white shadow-xl ring-4 ring-white dark:bg-graphite">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {store.logoUrl ? <img src={store.logoUrl} alt={`Logo ${store.name}`} className="size-full object-cover" />
              : <span aria-hidden style={{ background: colors.primary, color: colors.onPrimary }} className="grid size-full place-items-center text-4xl font-bold">{store.name[0]}</span>}
          </div>
          <div data-testid="nome-loja" style={{ background: `color-mix(in srgb, ${colors.header} 88%, transparent)` }} className="min-w-0 rounded-2xl px-4 py-2.5 shadow-lg backdrop-blur-sm">
            <h1 className="text-2xl font-extrabold leading-tight tracking-tight sm:text-3xl">{store.name}</h1>
            <p className="opacity-85">{store.segment}{store.city ? ` · ${store.city}` : ''}</p>
            {store.rating && (
              <p data-testid="nota-loja" className="mt-0.5 flex items-center gap-1 text-[15px] font-semibold">
                <Star className="size-4 fill-amber-400 text-amber-400" aria-hidden />
                <span>{store.rating.average.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</span>
                <span className="font-normal opacity-85">({store.rating.count} {store.rating.count === 1 ? 'avaliação' : 'avaliações'})</span>
              </p>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 pb-32">
        {status && (
          <div role="status" data-testid="situacao-loja" className={`mt-4 flex items-center gap-3 rounded-2xl px-4 py-3 ring-1 ${statusBox}`}>
            <span aria-hidden className="relative flex size-3.5 shrink-0">
              {status.kind === 'aberta' && <span className={`absolute inline-flex size-full animate-ping rounded-full opacity-60 ${dot}`} />}
              <span className={`relative inline-flex size-3.5 rounded-full ${dot}`} />
            </span>
            <div className="min-w-0"><p className="text-lg font-bold leading-tight">{status.title}</p><p className="text-[15px] opacity-80">{status.detail}</p></div>
          </div>
        )}
        {status && status.kind !== 'aberta' && !store.preview && !store.demo && (
          <p className="mt-2 flex gap-2 px-1 text-[15px] text-stone-600 dark:text-stone-400"><Info className="mt-0.5 size-4 shrink-0" aria-hidden />Pode olhar o cardápio à vontade. Os pedidos voltam assim que a loja abrir.</p>
        )}

        <ul data-testid="resumo-loja" className="mt-4 grid grid-cols-2 gap-2 text-[15px] sm:grid-cols-4">
          {store.delivery && store.areas.length > 0 && (
            <InfoTile icon={<Bike className="size-5" aria-hidden />} title="Entrega"
              text={minFee === 0 ? (store.deliveryMode === 'mapa' ? 'Grátis em algumas zonas' : 'Grátis em alguns bairros') : `a partir de ${formatCents(minFee!)}`}
              sub={Math.min(...etas) === Math.max(...etas) ? `${etas[0]} min` : `${Math.min(...etas)}–${Math.max(...etas)} min`} />
          )}
          {store.pickup && <InfoTile icon={<ShoppingBag className="size-5" aria-hidden />} title="Retirada" text="Sem taxa" sub={`pronto em ${store.pickupEta} min`} />}
          {pays.length > 0 && <InfoTile icon={<CreditCard className="size-5" aria-hidden />} title="Pagamento" text={pays.join(', ')} sub={store.pixOnline ? 'ou Pix pelo celular' : 'na entrega ou retirada'} />}
          {minOrder > 0 && <InfoTile icon={<ShoppingBag className="size-5" aria-hidden />} title="Pedido mínimo" text={formatCents(minOrder)} sub="para entrega" />}
        </ul>
        {store.description && <p className="mt-4 text-stone-700 dark:text-stone-300">{store.description}</p>}

        {canOrder && cart.ready && cart.lines.length === 0 && again.items.length > 0 && (
          <section data-testid="peca-de-novo" aria-labelledby="peca-de-novo-titulo" className="mt-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-stone-200 dark:bg-graphite dark:ring-stone-800">
            <p id="peca-de-novo-titulo" className="flex items-center gap-2 font-bold"><RotateCcw className="size-5 text-[var(--loja-destaque)]" aria-hidden />Peça de novo</p>
            <p className="mt-1 text-[15px] text-stone-700 dark:text-stone-300">{again.items.map(i => i.label).join(', ')}</p>
            {again.missing > 0 && <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">{again.missing === 1 ? '1 item do último pedido não está disponível hoje.' : `${again.missing} itens do último pedido não estão disponíveis hoje.`}</p>}
            <button type="button" onClick={() => { for (const i of again.items) cart.add(i.sel); hideTip(); toast('Seu último pedido foi para o carrinho. Confira antes de enviar.'); }}
              style={{ background: colors.primary, color: colors.onPrimary }}
              className="mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-xl font-semibold shadow-sm">
              Colocar no carrinho · {formatCents(again.total)}
            </button>
          </section>
        )}

        {showTip && canOrder && store.categories.length > 0 && (
          <aside data-testid="dica-como-pedir" aria-labelledby="como-pedir" className="relative mt-4 rounded-2xl bg-white p-4 pr-14 shadow-sm ring-1 ring-stone-200 dark:bg-graphite dark:ring-stone-800">
            <p id="como-pedir" className="flex items-center gap-2 font-bold"><Lightbulb className="size-5 text-amber-500" aria-hidden />Como pedir</p>
            <ol className="mt-2 space-y-1 text-[15px] text-stone-700 dark:text-stone-300">
              <li><b>1.</b> Toque no produto para ver os detalhes e escolher. No <b>+</b> ele vai direto para o carrinho.</li>
              <li><b>2.</b> Toque em <b>Ver carrinho</b>, lá embaixo, e confira.</li>
              <li><b>3.</b> Diga como quer receber e pagar e envie. Você acompanha o pedido pela tela.</li>
            </ol>
            <button onClick={hideTip} aria-label="Fechar dica" className="absolute right-2 top-2 grid size-11 place-items-center rounded-full text-stone-500 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-800"><X className="size-5" aria-hidden /></button>
          </aside>
        )}

        {store.categories.length > 0 ? (
          <>
            <div className="sticky top-0 z-10 -mx-4 mt-4 bg-stone-50/95 px-4 pb-2 pt-3 backdrop-blur dark:bg-ink/95">
              <label className="relative block">
                <span className="sr-only">Buscar no cardápio</span>
                <Search className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-stone-500 dark:text-stone-400" aria-hidden />
                <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar no cardápio"
                  className="h-12 w-full rounded-xl border-0 bg-white pl-11 pr-4 text-[17px] shadow-sm ring-1 ring-stone-300 focus:ring-2 focus:ring-[var(--loja-destaque)] dark:bg-graphite dark:ring-stone-700" />
              </label>
              {!term && (
                <nav ref={nav} aria-label="Categorias" className="mt-2 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
                  {store.categories.map(c => {
                    const on = active === c.id;
                    return (
                      <a key={c.id} href={`#cat-${c.id}`} data-cat={c.id} aria-current={on ? 'true' : undefined}
                        style={on ? { background: colors.primary, color: colors.onPrimary } : undefined}
                        className={`flex h-11 shrink-0 items-center rounded-full px-4 font-medium transition ${on ? 'shadow-sm' : 'bg-white ring-1 ring-stone-300 hover:ring-[var(--loja-destaque)] dark:bg-graphite dark:ring-stone-700'}`}>{c.name}</a>
                    );
                  })}
                </nav>
              )}
            </div>

            {!term && promos > 0 && (
              <p className="mt-3 flex items-center gap-2 rounded-2xl bg-emerald-50 px-4 py-3 text-[15px] font-medium text-emerald-900 ring-1 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:ring-emerald-800">
                <Sparkles className="size-5 shrink-0" aria-hidden />{promos === 1 ? '1 item está em promoção' : `${promos} itens estão em promoção`}. Procure a etiqueta verde.
              </p>
            )}

            {featured.length > 0 && (
              <section aria-labelledby="destaques" className="mt-5">
                <h2 id="destaques" className="flex items-center gap-2 text-xl font-bold"><Star className="size-5 fill-amber-400 text-amber-400" aria-hidden />Destaques da casa</h2>
                <div className="-mx-4 mt-3 flex snap-x gap-3 overflow-x-auto px-4 pb-2 [scrollbar-width:none]">
                  {featured.map(p => (
                    <button key={p.id} onClick={() => show(p)} className="w-44 shrink-0 snap-start overflow-hidden rounded-2xl bg-white text-left shadow-sm ring-1 ring-stone-200 transition active:scale-[.98] dark:bg-graphite dark:ring-stone-800">
                      <span className="relative block">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {p.imageUrl ? <img src={p.imageUrl} alt="" className="aspect-[4/3] w-full object-cover" />
                          : <Placeholder className="aspect-[4/3] w-full" />}
                        {discount(p) > 0 && <span className="absolute left-2 top-2 rounded-full bg-emerald-600 px-2 py-0.5 text-sm font-bold text-white">-{discount(p)}%</span>}
                      </span>
                      <span className="block p-3"><span className="line-clamp-2 font-semibold leading-snug">{p.name}</span><span className="mt-1 block font-bold text-[var(--loja-destaque)]">{priceLabel(p)}{p.compareAtCents && <s className="ml-2 text-sm font-normal text-stone-500 dark:text-stone-400">{formatCents(p.compareAtCents)}</s>}</span></span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {term && categories.length === 0 && (
              <div className="mt-8 rounded-2xl bg-white p-6 text-center ring-1 ring-stone-200 dark:bg-graphite dark:ring-stone-800">
                <Search className="mx-auto size-8 text-stone-400" aria-hidden />
                <p className="mt-2 text-lg font-semibold">Nada encontrado para “{q}”.</p>
                <p className="mt-1 text-stone-600 dark:text-stone-400">Tente uma palavra mais curta, como “coca” ou “bacon”.</p>
                <button onClick={() => setQ('')} className="mt-4 h-12 rounded-xl bg-white px-5 font-medium ring-1 ring-stone-300 dark:bg-graphite dark:ring-stone-700">Limpar busca</button>
              </div>
            )}

            {categories.map(c => {
              const withPhotos = c.products.some(p => p.imageUrl);
              return (
                <section key={c.id} id={`cat-${c.id}`} aria-labelledby={`h-${c.id}`} className="scroll-mt-36 pt-7">
                  <div className="flex items-baseline justify-between gap-3">
                    <h2 id={`h-${c.id}`} className="text-xl font-bold">{c.name}</h2>
                    <span className="shrink-0 text-sm text-stone-500 dark:text-stone-400">{c.products.length} {c.products.length === 1 ? 'item' : 'itens'}</span>
                  </div>
                  {c.description && <p className="text-stone-600 dark:text-stone-400">{c.description}</p>}
                  {c.kind === 'pizza' && c.maxFlavors > 1 && (
                    <p className="mt-2 flex gap-2 rounded-xl bg-amber-50 px-3 py-2 text-[15px] text-amber-950 ring-1 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-100 dark:ring-amber-800"><Lightbulb className="mt-0.5 size-4 shrink-0" aria-hidden />Dá para montar com até {c.maxFlavors} sabores. Cobra-se {PIZZA_RULES[store.pizzaRule]}.</p>
                  )}
                  <ul className="mt-3 space-y-3">
                    {c.products.map(p => {
                      const qty = inCart.get(p.id) ?? 0;
                      const simple = isSimple(p, c);
                      return (
                        <li key={p.id} className={`relative rounded-2xl bg-white shadow-sm transition dark:bg-graphite ${qty ? 'ring-2 ring-[var(--loja-destaque)]' : 'ring-1 ring-stone-200 dark:ring-stone-800'} ${p.available ? '' : 'opacity-60'}`}>
                          <button onClick={() => show(p)}
                            className="flex w-full gap-3 p-3 text-left">
                            <span className={`min-w-0 flex-1 ${simple && canOrder && !p.imageUrl && !withPhotos ? (qty ? 'pr-32' : 'pr-12') : ''}`}>
                              <span className="block font-semibold leading-snug">{p.name}</span>
                              {p.description && <span className="mt-1 line-clamp-2 block text-[15px] leading-snug text-stone-600 dark:text-stone-400">{p.description}</span>}
                              <span className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                                <span className="text-lg font-bold text-[var(--loja-destaque)]">{priceLabel(p)}</span>
                                {p.compareAtCents && <s className="text-sm text-stone-500 dark:text-stone-400" aria-label={`antes ${formatCents(p.compareAtCents)}`}>{formatCents(p.compareAtCents)}</s>}
                                {p.compareAtCents && <span className="rounded-full bg-emerald-100 dark:bg-emerald-950/60 px-2 py-0.5 text-sm font-semibold text-emerald-800 dark:text-emerald-300">-{discount(p)}%</span>}
                                {p.combo && <span className="rounded-full bg-amber-100 dark:bg-amber-950/60 px-2 py-0.5 text-sm font-semibold text-amber-900 dark:text-amber-200">Combo</span>}
                                {!p.available && <span className="rounded-full bg-stone-200 px-2 py-0.5 text-sm font-medium text-stone-700 dark:bg-stone-700 dark:text-stone-300">Esgotado</span>}
                              </span>
                              {p.available && !simple && (
                                <span className="mt-1.5 flex items-center gap-1 text-sm text-stone-500 dark:text-stone-400">
                                  {p.sizes.length ? `${p.sizes.length} tamanhos` : p.combo ? 'Monte do seu jeito' : c.kind === 'pizza' ? 'Escolha os sabores' : 'Tem opções e adicionais'}<ChevronRight className="size-4" aria-hidden />
                                </span>
                              )}
                            </span>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            {p.imageUrl ? <img src={p.imageUrl} alt="" loading="lazy" className="size-28 shrink-0 rounded-xl object-cover" />
                              : withPhotos ? <Placeholder className="size-28 shrink-0 rounded-xl" /> : null}
                          </button>
                          {qty > 0 && !(simple && canOrder) && <span className="pointer-events-none absolute left-3 top-0 -translate-y-1/2 rounded-full px-2 py-0.5 text-xs font-bold shadow" style={{ background: colors.primary, color: colors.onPrimary }}>{qty} no carrinho</span>}
                          {simple && canOrder && (qty > 0 ? (
                            // Contador: − quantidade +. Em zero, volta a ficar só o +.
                            <div role="group" aria-label={`Quantidade de ${p.name}`} data-testid="contador"
                              className="absolute bottom-2 right-2 flex items-center gap-1 rounded-full bg-white p-0.5 shadow-lg ring-1 ring-stone-200 dark:bg-graphite dark:ring-stone-800">
                              <button onClick={() => quickRemove(p)} aria-label={qty === 1 ? `Tirar ${p.name} do carrinho` : `Tirar uma ${p.name}`}
                                className="grid size-11 place-items-center rounded-full text-[var(--loja-destaque)] ring-2 ring-[var(--loja-destaque)] transition active:scale-90">
                                <Minus className="size-6" aria-hidden />
                              </button>
                              <span aria-live="polite" aria-label={`${qty} no carrinho`} className="min-w-8 text-center text-lg font-bold tabular-nums">{qty}</span>
                              <button onClick={() => quickAdd(p)} aria-label={`Pôr mais uma ${p.name}`} disabled={qty >= 99}
                                style={{ background: colors.primary, color: colors.onPrimary }}
                                className="grid size-11 place-items-center rounded-full transition active:scale-90 disabled:opacity-50">
                                <Plus className="size-6" aria-hidden />
                              </button>
                            </div>
                          ) : (
                            <button onClick={() => quickAdd(p)} aria-label={`Pôr ${p.name} no carrinho`}
                              style={{ background: colors.primary, color: colors.onPrimary }}
                              className="absolute bottom-2 right-2 grid size-11 place-items-center rounded-full shadow-lg ring-2 ring-white transition active:scale-90">
                              <Plus className="size-6" aria-hidden />
                            </button>
                          ))}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
          </>
        ) : (
          <div className="mt-6 rounded-2xl bg-white p-6 text-center ring-1 ring-stone-200 dark:bg-graphite dark:ring-stone-800">
            <UtensilsCrossed className="mx-auto size-8 text-stone-400" aria-hidden />
            <p className="mt-2 font-semibold">O cardápio desta loja está sendo preparado.</p>
            <p className="mt-1 text-stone-600 dark:text-stone-400">Enquanto isso, fale direto com o estabelecimento.</p>
          </div>
        )}

        <StoreInfo store={store} />
        <p className="-mb-2 text-center text-xs text-stone-500 dark:text-stone-400" data-testid="tecnologia-nextmenu">
          <a href="/" className="inline-flex min-h-11 items-center gap-1.5 hover:text-stone-700 dark:hover:text-stone-300">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/nextmenu-symbol.svg" alt="" width={12} height={13} className="h-3.5 w-auto opacity-80" />Tecnologia NextMenu
          </a>
        </p>
      </main>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-stone-200 bg-white/95 px-4 py-3 backdrop-blur dark:border-stone-800 dark:bg-ink/95">
        {added && (
          <p role="status" className="feedback-in mx-auto mb-2 flex max-w-3xl items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-center font-medium text-white">
            <Check className="size-5 shrink-0" aria-hidden />{added}
          </p>
        )}
        {cartCount > 0 ? (
          <Link href={`/loja/${store.slug}/finalizar`} style={{ background: colors.primary, color: colors.onPrimary }}
            className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-2 rounded-2xl px-5 text-lg font-semibold shadow-lg">
            <span className="flex items-center gap-2"><span key={cartCount} className="carrinho-pula inline-flex"><ShoppingBag className="size-6" aria-hidden /></span>Ver carrinho ({cartCount})</span>
            <RollingNumber value={formatCents(cartTotal)} />
          </Link>
        ) : store.whatsapp ? (
          <a href={whatsappLink(store.whatsapp, `Olá, ${store.name}! Tenho uma dúvida sobre o cardápio.`)} target="_blank" rel="noopener noreferrer"
            className="mx-auto flex h-14 max-w-3xl items-center justify-center gap-2 rounded-2xl text-lg font-semibold ring-1 ring-stone-300 dark:ring-stone-700">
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
            <button onClick={hide} aria-label="Fechar" className="absolute right-3 top-3 grid size-12 place-items-center rounded-full bg-white/95 text-stone-900 shadow-md dark:bg-ink/95 dark:text-stone-100"><X className="size-6" aria-hidden /></button>
            <ProductSheet key={open.product.id} store={store} product={open.product} category={open.category} colors={colors}
              canOrder={canOrder} closedReason={closedReason} onClose={hide}
              onAdd={sel => { cart.add(sel); hide(); hideTip(); toast(`${open.product.name} foi para o carrinho.`); }} />
          </div>
        )}
      </dialog>
    </div>
  );
}

function InfoTile({ icon, title, text, sub }: { icon: React.ReactNode; title: string; text: string; sub: string }) {
  return (
    <li className="rounded-2xl bg-white p-3 shadow-sm ring-1 ring-stone-200 dark:bg-graphite dark:ring-stone-800">
      <p className="flex items-center gap-1.5 text-sm font-medium text-stone-500 dark:text-stone-400">{icon}{title}</p>
      <p className="mt-1 font-semibold leading-snug">{text}</p>
      <p className="text-sm text-stone-600 dark:text-stone-400">{sub}</p>
    </li>
  );
}

function Placeholder({ className }: { className: string }) {
  return (
    <span aria-hidden className={`grid place-items-center bg-[color-mix(in_oklab,var(--loja)_12%,white)] text-[color-mix(in_oklab,var(--loja)_60%,black)] dark:bg-[color-mix(in_oklab,var(--loja)_22%,#242424)] dark:text-[color-mix(in_oklab,var(--loja)_55%,white)] ${className}`}>
      <UtensilsCrossed className="size-8 opacity-60" />
    </span>
  );
}

const shiftLabel = (s: { opens: string; closes: string }) => s.opens === s.closes ? '24 horas' : `${s.opens} às ${s.closes}`;

function StoreInfo({ store }: { store: PublicStore }) {
  const byDay = WEEKDAYS.map((name, d) => ({ d, name, text: store.weekly.filter(s => s.weekday === d).map(shiftLabel).join(' e ') || 'Fechado' }));
  const sameEveryDay = byDay.every(x => x.text === byDay[0].text);
  const [today, setToday] = useState<number | null>(null);
  useEffect(() => {
    const wd = new Intl.DateTimeFormat('en-US', { timeZone: store.timezone, weekday: 'short' }).format(new Date());
    setToday(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(wd));
  }, [store.timezone]);
  const pays = [store.payments.cash && 'Dinheiro', store.payments.card && 'Cartão', store.payments.pix && 'Pix'].filter(Boolean).join(' · ');
  return (
    <section aria-labelledby="sobre" className="mt-10 space-y-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-stone-200 dark:bg-graphite dark:ring-stone-800">
      <h2 id="sobre" className="text-xl font-bold">Sobre a loja</h2>
      {store.weekly.length > 0 && (
        <div>
          <h3 className="flex items-center gap-2 font-semibold"><Clock className="size-5" aria-hidden />Horários</h3>
          {sameEveryDay ? <p className="mt-2">Todos os dias: <b>{byDay[0].text}</b></p> : (
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
              {byDay.map(d => (
                <div key={d.name} className={`contents ${d.d === today ? 'font-bold' : ''}`}>
                  <dt className={d.d === today ? '' : 'text-stone-600 dark:text-stone-400'}>{d.name}{d.d === today ? ' (hoje)' : ''}</dt>
                  <dd>{d.text}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      )}
      {store.delivery && store.areas.length > 0 && (
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center gap-2 font-semibold"><Bike className="size-5" aria-hidden />{store.deliveryMode === 'mapa' ? 'Zonas de entrega e taxas' : 'Bairros atendidos e taxas'} ({store.areas.length})</summary>
          {store.deliveryMode === 'mapa' && <p className="text-sm text-stone-600 dark:text-stone-400">Na hora de finalizar, você marca o endereço no mapa e a taxa aparece sozinha.</p>}
          <ul className="mt-2 divide-y divide-stone-200 dark:divide-stone-800">
            {store.areas.map(a => (
              <li key={a.name} className="flex flex-wrap items-center justify-between gap-x-3 py-2">
                <span className="flex items-center gap-2">{a.color && <span aria-hidden className="size-3 rounded-full" style={{ background: a.color }} />}{a.name}</span>
                <span className="text-stone-700 dark:text-stone-300">{a.feeCents ? formatCents(a.feeCents) : 'Grátis'} · {a.etaMinutes} min{a.minOrderCents ? ` · mínimo ${formatCents(a.minOrderCents)}` : ''}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {pays && <p className="flex items-center gap-2"><CreditCard className="size-5 shrink-0" aria-hidden /><span><strong>Pagamento:</strong> {pays} (na entrega ou retirada){store.pixOnline ? '. Também aceita Pix pelo celular na hora de pedir.' : ''}</span></p>}
      {store.address && <p className="flex items-center gap-2"><MapPin className="size-5 shrink-0" aria-hidden />{store.address}{store.city ? `, ${store.city}` : ''}{store.state ? ` – ${store.state}` : ''}</p>}
      {store.location && <a href={`https://www.google.com/maps/search/?api=1&query=${store.location.lat},${store.location.lng}`} target="_blank" rel="noopener noreferrer" data-testid="como-chegar" className="flex items-center gap-2 font-medium underline"><MapPin className="size-5 shrink-0" aria-hidden />Como chegar (ver no mapa)</a>}
      {store.pickup && !store.delivery && <p className="flex items-center gap-2"><Store className="size-5 shrink-0" aria-hidden />Somente retirada no local.</p>}
      {store.instagram && <a href={`https://instagram.com/${store.instagram}`} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center gap-2 font-medium underline"><AtSign className="size-5" aria-hidden />@{store.instagram}</a>}
      {!store.preview && !store.demo && <Link href={`/loja/${store.slug}/privacidade`} className="flex min-h-11 items-center gap-2 text-sm text-stone-600 underline dark:text-stone-400"><ShieldCheck className="size-5" aria-hidden />Seus dados e privacidade</Link>}
      {!store.preview && !store.demo && <p className="flex flex-wrap gap-x-4 text-sm text-stone-600 dark:text-stone-400"><Link href="/conta" className="min-h-11 py-3 underline">Minha conta</Link><Link href="/termos-cliente" className="min-h-11 py-3 underline">Termos do cliente</Link></p>}
    </section>
  );
}
