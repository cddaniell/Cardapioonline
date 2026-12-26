'use client';
import { PIZZA_RULES } from '@/lib/cart';
import { useMemo, useState } from 'react';
import { Check, Minus, Plus } from 'lucide-react';
import type { PublicCategory, PublicProduct, PublicStore } from '@/server/storefront/service';
import { formatCents } from '@/lib/money';
import { priceSelection, type CartOption } from '@/lib/cart';

/**
 * Tela do produto com as escolhas: tamanho, sabores (pizza), adicionais, quantidade e observação.
 * Botões grandes, uma escolha por linha e o preço sempre visível no botão de adicionar.
 */
const choiceLabel = (min: number, max: number) =>
  min === 0 ? (max === 1 ? 'Opcional · escolha 1' : `Opcional · até ${max}`) : min === max ? `Obrigatório · escolha ${min}` : `Obrigatório · de ${min} a ${max}`;

export function ProductSheet({ store, product, category, canOrder, closedReason, onAdd, onClose, colors }: {
  store: PublicStore; product: PublicProduct; category: PublicCategory; canOrder: boolean; closedReason: string | null;
  onAdd: (sel: Parameters<typeof priceSelection>[1]) => void; onClose: () => void;
  colors: { primary: string; onPrimary: string };
}) {
  const [sizeId, setSizeId] = useState<string | null>(product.sizes[0]?.id ?? null);
  const [extraFlavors, setExtraFlavors] = useState<string[]>([]);
  // Etapa obrigatória com uma só opção (ex.: a batata fixa do combo) já vem marcada.
  const [options, setOptions] = useState<CartOption[]>(() => product.groups.filter(g => g.min >= 1 && g.items.length === 1).map(g => ({ groupId: g.id, itemId: g.items[0].id })));
  const [qty, setQty] = useState(1);
  const [notes, setNotes] = useState('');
  const [tried, setTried] = useState(false);

  const size = product.sizes.find(s => s.id === sizeId);
  const isPizza = category.kind === 'pizza' && category.maxFlavors > 1;
  const flavorChoices = isPizza ? category.products.filter(p => p.id !== product.id && p.available && (!size || p.sizes.some(s => s.name === size.name))) : [];
  const sel = { productId: product.id, sizeId, flavorIds: extraFlavors.length ? [product.id, ...extraFlavors] : undefined, options, quantity: qty, notes };
  const priced = useMemo(() => priceSelection(store, sel), [store, sel.sizeId, extraFlavors, options, qty, notes]); // eslint-disable-line react-hooks/exhaustive-deps

  function toggle(groupId: string, itemId: string, max: number) {
    const has = options.some(o => o.groupId === groupId && o.itemId === itemId);
    if (has) return setOptions(options.filter(o => !(o.groupId === groupId && o.itemId === itemId)));
    const inGroup = options.filter(o => o.groupId === groupId);
    // Grupo de escolha única: trocar a opção em vez de bloquear.
    if (max === 1) return setOptions([...options.filter(o => o.groupId !== groupId), { groupId, itemId }]);
    if (inGroup.length >= max) return;
    setOptions([...options, { groupId, itemId }]);
  }

  function add() {
    setTried(true);
    const missing = product.groups.find(g => options.filter(o => o.groupId === g.id).length < g.min);
    if (missing) document.getElementById(`grupo-${missing.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (!priced.ok || !canOrder) return;
    onAdd({ ...sel, notes: notes.trim() });
  }

  const box = 'flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-left';
  return (
    <div className="space-y-5 px-5 pt-5">
      <div>
        <h2 id="produto-nome" className="pr-12 text-2xl font-bold">{product.name}</h2>
        {product.description && <p className="mt-2 text-stone-700 dark:text-stone-300">{product.description}</p>}
        {!product.sizes.length && (
          <p className="mt-3 flex flex-wrap items-baseline gap-2">
            <span className="text-xl font-bold text-[var(--loja-destaque)]">{formatCents(product.priceCents)}</span>
            {product.compareAtCents && <s className="text-stone-500 dark:text-stone-300">{formatCents(product.compareAtCents)}</s>}
            {product.compareAtCents && <span className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">Economize {formatCents(product.compareAtCents - product.priceCents)}</span>}
          </p>
        )}
        {!product.available && <p className="mt-3 rounded-xl bg-stone-100 px-4 py-3 font-medium dark:bg-stone-800">Esgotado no momento.</p>}
      </div>

      {product.available && product.sizes.length > 0 && (
        <fieldset>
          <legend className="font-bold">Tamanho</legend>
          <p className="text-sm text-stone-600 dark:text-stone-300">Obrigatório · escolha 1</p>
          <div className="mt-2 divide-y divide-stone-200 overflow-hidden rounded-xl ring-1 ring-stone-200 dark:divide-stone-800 dark:ring-stone-800">
            {product.sizes.map(s => (
              <label key={s.id} className={`${box} cursor-pointer has-[:checked]:bg-stone-100 dark:has-[:checked]:bg-stone-800`}>
                <span className="flex items-center gap-3"><input type="radio" name="tamanho" checked={sizeId === s.id} onChange={() => { setSizeId(s.id); setExtraFlavors([]); }} className="size-6 accent-[var(--loja-destaque)]" />{s.name}</span>
                <span className="font-semibold">{formatCents(s.priceCents)}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {product.available && isPizza && (
        <fieldset>
          <legend className="font-bold">Quer mais sabores?</legend>
          <p className="text-sm text-stone-600 dark:text-stone-300">Opcional · até {category.maxFlavors - 1} além de {product.name}. Cobra-se {PIZZA_RULES[store.pizzaRule]}.</p>
          <div className="mt-2 divide-y divide-stone-200 overflow-hidden rounded-xl ring-1 ring-stone-200 dark:divide-stone-800 dark:ring-stone-800">
            {flavorChoices.map(f => {
              const on = extraFlavors.includes(f.id);
              const full = !on && extraFlavors.length >= category.maxFlavors - 1;
              const fp = size ? f.sizes.find(s => s.name === size.name)?.priceCents : f.priceCents;
              return (
                <label key={f.id} className={`${box} cursor-pointer has-[:checked]:bg-stone-100 dark:has-[:checked]:bg-stone-800 ${full ? 'opacity-50' : ''}`}>
                  <span className="flex items-center gap-3"><input type="checkbox" checked={on} disabled={full} onChange={() => setExtraFlavors(on ? extraFlavors.filter(x => x !== f.id) : [...extraFlavors, f.id])} className="size-6 accent-[var(--loja-destaque)]" />{f.name}</span>
                  {fp !== undefined && <span className="text-stone-700 dark:text-stone-300">{formatCents(fp)}</span>}
                </label>
              );
            })}
            {flavorChoices.length === 0 && <p className="px-4 py-3 text-stone-600 dark:text-stone-300">Nenhum outro sabor disponível neste tamanho.</p>}
          </div>
        </fieldset>
      )}

      {product.available && product.groups.map(g => {
        const count = options.filter(o => o.groupId === g.id).length;
        const missing = tried && count < g.min;
        return (
          <fieldset key={g.id} id={`grupo-${g.id}`}>
            <legend className="flex w-full items-center justify-between gap-3">
              <span className="font-bold">{g.name}</span>
              {g.min > 0 && count >= g.min
                ? <span className="flex shrink-0 items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-950/60 px-2 py-0.5 text-sm font-semibold text-emerald-800 dark:text-emerald-300"><Check className="size-4" aria-hidden />Pronto</span>
                : g.min > 0
                  ? <span className={`shrink-0 rounded-full px-2 py-0.5 text-sm font-semibold ${missing ? 'bg-red-100 text-red-800 dark:bg-red-950/40 dark:text-red-300' : 'bg-stone-800 text-white'}`}>Obrigatório</span>
                  : <span className="shrink-0 rounded-full bg-stone-100 px-2 py-0.5 text-sm font-medium text-stone-700 dark:bg-stone-800 dark:text-stone-300">Opcional</span>}
            </legend>
            <p className={`text-sm ${missing ? 'font-semibold text-red-700 dark:text-red-300' : 'text-stone-600 dark:text-stone-400'}`}>{missing ? `Escolha ${g.min === 1 ? 'uma opção' : `pelo menos ${g.min}`}` : choiceLabel(g.min, g.max)}{g.max > 1 ? ` · ${count} de ${g.max}` : ''}</p>
            <div className={`mt-2 divide-y divide-stone-200 dark:divide-stone-800 overflow-hidden rounded-xl ring-1 ${missing ? 'ring-red-400' : 'ring-stone-200 dark:ring-stone-800'}`}>
              {g.items.map(i => {
                const on = options.some(o => o.groupId === g.id && o.itemId === i.id);
                const full = !on && g.max > 1 && count >= g.max;
                return (
                  <label key={i.id} className={`${box} cursor-pointer has-[:checked]:bg-stone-100 dark:has-[:checked]:bg-stone-800 ${full ? 'opacity-50' : ''}`}>
                    <span className="flex items-center gap-3"><input type={g.max === 1 ? 'radio' : 'checkbox'} name={`g-${g.id}`} checked={on} disabled={full} onChange={() => toggle(g.id, i.id, g.max)} onClick={() => { if (g.max === 1 && on && g.min === 0) toggle(g.id, i.id, g.max); }} className="size-6 accent-[var(--loja-destaque)]" />{i.name}</span>
                    <span className="font-semibold">{i.priceCents ? `+ ${formatCents(i.priceCents)}` : 'grátis'}</span>
                  </label>
                );
              })}
              {g.items.length === 0 && <p className="px-4 py-3 text-stone-600 dark:text-stone-300">Sem opções disponíveis agora.</p>}
            </div>
          </fieldset>
        );
      })}

      {product.available && (
        <>
          <label className="block">
            <span className="font-bold">Alguma observação?</span>
            <textarea value={notes} onChange={e => setNotes(e.target.value)} maxLength={140} rows={2} placeholder="Ex.: sem cebola"
              className="mt-2 block w-full rounded-xl border-0 px-4 py-3 text-[17px] ring-1 ring-stone-300 focus:ring-2 focus:ring-[var(--loja-destaque)] dark:ring-stone-700" />
            <span className="mt-1 block text-sm text-stone-500 dark:text-stone-300">Para tirar ou trocar algo. Itens que custam a mais, escolha nas opções acima.</span>
          </label>
          <div className="flex items-center justify-between gap-4">
            <span className="font-bold">Quantidade</span>
            <div className="flex items-center gap-1 rounded-2xl ring-1 ring-stone-300 dark:ring-stone-700">
              <button type="button" onClick={() => setQty(Math.max(1, qty - 1))} aria-label="Diminuir quantidade" className="grid size-14 place-items-center"><Minus className="size-6" aria-hidden /></button>
              <span aria-live="polite" className="w-8 text-center text-xl font-bold">{qty}</span>
              <button type="button" onClick={() => setQty(Math.min(50, qty + 1))} aria-label="Aumentar quantidade" className="grid size-14 place-items-center"><Plus className="size-6" aria-hidden /></button>
            </div>
          </div>
        </>
      )}

      <div className="sticky bottom-0 -mx-5 space-y-2 border-t border-stone-200 bg-white px-5 py-3 dark:border-stone-800 dark:bg-graphite">
        {product.available && !canOrder && closedReason && <p className="rounded-xl bg-amber-50 px-4 py-2 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">{closedReason}</p>}
        {tried && !priced.ok && <p role="alert" className="font-medium text-red-700 dark:text-red-300">{priced.error}</p>}
        {product.available && canOrder ? (
          <button type="button" onClick={add} style={{ background: colors.primary, color: colors.onPrimary }} className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl text-lg font-semibold">
            <Check className="size-6" aria-hidden />Adicionar{priced.ok ? ` · ${formatCents(priced.value.lineCents)}` : ''}
          </button>
        ) : null}
        <button type="button" onClick={onClose} className="h-12 w-full rounded-2xl font-medium ring-1 ring-stone-300 dark:ring-stone-700">Voltar ao cardápio</button>
      </div>
    </div>
  );
}
