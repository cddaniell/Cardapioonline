'use client';
import { useMemo, useRef, useState } from 'react';
import { Minus, Plus, Search, Trash2, X } from 'lucide-react';
import type { PublicCategory, PublicProduct, PublicStore } from '@/server/storefront/service';
import { ProductSheet } from '@/app/loja/[slug]/product-sheet';
import { priceSelection, type CartSelection } from '@/lib/cart';
import { formatCents } from '@/lib/money';
import { fold } from '@/lib/text';

export type PickedLine = CartSelection & { key: string };

/**
 * Montador de itens da equipe (PDV e comanda): busca, produtos por categoria em botões grandes,
 * a mesma tela de escolhas da vitrine (tamanho, sabores, adicionais) e a lista com quantidade.
 */
export function ItemPicker({ store, lines, setLines }: { store: PublicStore; lines: PickedLine[]; setLines: (l: PickedLine[]) => void }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<{ product: PublicProduct; category: PublicCategory } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const colors = { primary: '#1c1917', onPrimary: '#ffffff' };

  const cats = useMemo(() => {
    const f = fold(q.trim());
    return store.categories.map(c => ({ ...c, products: c.products.filter(p => !f || fold(p.name).includes(f)) })).filter(c => c.products.length);
  }, [store.categories, q]);

  function pick(product: PublicProduct, category: PublicCategory) {
    if (!product.available) return;
    const simple = product.sizes.length === 0 && product.groups.every(g => g.min === 0 && g.items.length === 0) && category.kind !== 'pizza';
    // Produto sem escolhas entra direto (soma 1 se já estiver na lista).
    if (simple) {
      const same = lines.find(l => l.productId === product.id && !l.sizeId && l.options.length === 0 && !l.notes && !l.flavorIds);
      if (same) setLines(lines.map(l => l === same ? { ...l, quantity: Math.min(50, l.quantity + 1) } : l));
      else setLines([...lines, { key: crypto.randomUUID(), productId: product.id, options: [], quantity: 1, notes: '' }]);
      return;
    }
    setOpen({ product, category });
    dialog.current?.showModal();
  }
  const hide = () => dialog.current?.close();
  const total = lines.reduce((n, l) => { const r = priceSelection(store, l); return n + (r.ok ? r.value.lineCents : 0); }, 0);

  return (
    <div className="space-y-4">
      <label className="relative block">
        <span className="sr-only">Buscar produto</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-stone-400" aria-hidden />
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar produto" className="h-12 w-full rounded-xl border-0 pl-10 pr-3 ring-1 ring-stone-300 dark:bg-stone-900 dark:ring-stone-700" />
      </label>
      <div className="space-y-4" data-testid="produtos-pdv">
        {cats.map(c => (
          <section key={c.id}>
            <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-300">{c.name}</h3>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
              {c.products.map(p => (
                <button key={p.id} type="button" onClick={() => pick(p, c)} disabled={!p.available}
                  className="flex min-h-20 flex-col items-start justify-between rounded-xl bg-white p-3 text-left ring-1 ring-stone-200 hover:ring-2 hover:ring-brand-500 disabled:opacity-50 dark:bg-stone-900 dark:ring-stone-800">
                  <span className="font-semibold leading-tight">{p.name}</span>
                  <span className="text-sm text-stone-600 dark:text-stone-400">{!p.available ? 'Indisponível' : p.sizes.length ? `a partir de ${formatCents(Math.min(...p.sizes.map(s => s.priceCents)))}` : formatCents(p.priceCents)}</span>
                </button>
              ))}
            </div>
          </section>
        ))}
        {cats.length === 0 && <p className="text-sm text-stone-600 dark:text-stone-300">Nenhum produto encontrado.</p>}
      </div>

      <section aria-label="Itens escolhidos" className="rounded-xl bg-white p-3 ring-1 ring-stone-200 dark:bg-stone-900 dark:ring-stone-800">
        <h3 className="font-semibold">Itens ({lines.reduce((n, l) => n + l.quantity, 0)})</h3>
        {lines.length === 0 ? <p className="mt-1 text-sm text-stone-600 dark:text-stone-300">Toque nos produtos para adicionar.</p> : (
          <ul className="mt-2 divide-y divide-stone-200 dark:divide-stone-800" data-testid="itens-escolhidos">
            {lines.map(l => {
              const r = priceSelection(store, l);
              return (
                <li key={l.key} className="flex items-center gap-2 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{r.ok ? `${r.value.name}${r.value.sizeName ? ` (${r.value.sizeName})` : ''}` : r.error}</p>
                    {r.ok && r.value.options.length > 0 && <p className="text-sm text-stone-600 dark:text-stone-300">+ {r.value.options.map(o => o.optionName).join(', ')}</p>}
                    {l.notes && <p className="text-sm text-stone-600 dark:text-stone-300">Obs.: {l.notes}</p>}
                  </div>
                  <div className="flex items-center rounded-lg ring-1 ring-stone-300 dark:ring-stone-700">
                    <button type="button" aria-label="Diminuir" onClick={() => setLines(l.quantity > 1 ? lines.map(x => x === l ? { ...x, quantity: x.quantity - 1 } : x) : lines.filter(x => x !== l))} className="grid size-10 place-items-center"><Minus className="size-4" aria-hidden /></button>
                    <span className="w-6 text-center font-semibold">{l.quantity}</span>
                    <button type="button" aria-label="Aumentar" onClick={() => setLines(lines.map(x => x === l ? { ...x, quantity: Math.min(50, x.quantity + 1) } : x))} className="grid size-10 place-items-center"><Plus className="size-4" aria-hidden /></button>
                  </div>
                  <span className="w-20 text-right font-semibold">{r.ok ? formatCents(r.value.lineCents) : '—'}</span>
                  <button type="button" aria-label="Remover item" onClick={() => setLines(lines.filter(x => x !== l))} className="grid size-10 place-items-center text-red-700"><Trash2 className="size-4" aria-hidden /></button>
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-2 flex justify-between border-t border-stone-200 pt-2 text-lg font-bold dark:border-stone-800"><span>Total</span><span data-testid="total-itens">{formatCents(total)}</span></p>
      </section>

      <dialog ref={dialog} onClose={() => setOpen(null)} aria-labelledby="produto-nome"
        className="m-0 mt-auto max-h-[92dvh] w-full max-w-none rounded-t-3xl p-0 text-stone-900 backdrop:bg-black/50 sm:m-auto sm:max-w-lg sm:rounded-3xl">
        {open && (
          <div className="relative">
            <button type="button" onClick={hide} aria-label="Fechar" className="absolute right-3 top-3 z-10 grid size-12 place-items-center rounded-full bg-white/95 shadow-md"><X className="size-6" aria-hidden /></button>
            <ProductSheet key={open.product.id} store={store} product={open.product} category={open.category} colors={colors}
              canOrder closedReason={null} onClose={hide}
              onAdd={sel => { setLines([...lines, { ...sel, key: crypto.randomUUID() }]); hide(); }} />
          </div>
        )}
      </dialog>
    </div>
  );
}

/** Linhas para enviar ao servidor (sem a chave da tela). */
export const toSelections = (lines: PickedLine[]) => lines.map(({ key: _k, ...s }) => ({ ...s, notes: s.notes ?? '' }));
export const linesTotal = (store: PublicStore, lines: PickedLine[]) =>
  lines.reduce((n, l) => { const r = priceSelection(store, l); return n + (r.ok ? r.value.lineCents : 0); }, 0);
