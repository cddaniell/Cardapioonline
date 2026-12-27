'use client';
import { useActionState, useEffect, useRef, useState } from 'react';
import { ImagePlus, Plus, Trash2 } from 'lucide-react';
import { cn } from '@/lib/cn';
import { formatCents } from '@/lib/money';
import { Field, FormMessage, SubmitButton } from '@/components/ui/form';
import { saveComboAction } from './actions';

const inputClass = 'block w-full rounded-lg border-0 bg-white px-3 h-11 text-stone-900 ring-1 ring-inset ring-stone-300 placeholder:text-stone-400 focus:ring-2 focus:ring-brand-500 dark:bg-stone-900 dark:text-stone-100 dark:ring-stone-700';
const err = (m?: string) => m ? <p className="mt-1 text-sm text-red-600 dark:text-red-400">{m}</p> : null;

export interface ComboCandidate { id: string; name: string; price_cents: number; category: string; is_available: boolean }
export interface ComboFormData {
  id?: string; categoryId?: string; name?: string; description?: string; price?: string; compareAt?: string;
  featured?: boolean; available?: boolean; imageUrl?: string | null; groupIds: string[];
  steps: { name: string; min: number; max: number; items: { productId: string; extra: string }[] }[];
}
type Step = { key: number; name: string; min: number; max: number; picked: string[]; extras: Record<string, string> };
let k = 1;

const SUGGESTIONS = ['Escolha o lanche', 'Escolha o acompanhamento', 'Escolha a bebida', 'Escolha a sobremesa'];

export function ComboForm({ combo, categories, candidates, groups, canChangePrice }: {
  combo: ComboFormData; categories: { id: string; name: string }[]; candidates: ComboCandidate[];
  groups: { id: string; name: string; min_choices: number; max_choices: number; items: { name: string }[] }[]; canChangePrice: boolean;
}) {
  const [state, action] = useActionState(saveComboAction, undefined);
  // O React limpa o formulário depois de enviar; remontar faz as caixas de seleção mostrarem o valor certo.
  const [round, setRound] = useState(0);
  useEffect(() => { if (state) setRound(r => r + 1); }, [state]);
  const [steps, setSteps] = useState<Step[]>(combo.steps.length
    ? combo.steps.map(s => ({ key: k++, name: s.name, min: s.min, max: s.max, picked: s.items.map(i => i.productId), extras: Object.fromEntries(s.items.map(i => [i.productId, i.extra])) }))
    : [{ key: k++, name: 'Escolha o lanche', min: 1, max: 1, picked: [], extras: {} }, { key: k++, name: 'Escolha a bebida', min: 1, max: 1, picked: [], extras: {} }]);
  const [preview, setPreview] = useState<string | null>(combo.imageUrl ?? null);
  const [removeImage, setRemoveImage] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const f = state?.fields ?? {};
  const stepErr = Object.entries(f).find(([key]) => key.startsWith('steps'))?.[1];
  const byCategory = candidates.reduce<Record<string, ComboCandidate[]>>((acc, c) => { (acc[c.category] ??= []).push(c); return acc; }, {});
  const priceOf = (id: string) => candidates.find(c => c.id === id)?.price_cents ?? 0;
  // "Comprando separado": a opção mais barata de cada etapa obrigatória, vezes o mínimo.
  const separate = steps.reduce((sum, s) => s.min > 0 && s.picked.length ? sum + Math.min(...s.picked.map(priceOf)) * s.min : sum, 0);

  const set = (key: number, patch: Partial<Step>) => setSteps(steps.map(s => s.key === key ? { ...s, ...patch } : s));
  const togglePick = (s: Step, id: string) => set(s.key, { picked: s.picked.includes(id) ? s.picked.filter(x => x !== id) : [...s.picked, id] });

  return (
    <form action={action} key={round} className="space-y-6" noValidate encType="multipart/form-data">
      {combo.id && <input type="hidden" name="id" value={combo.id} />}
      <FormMessage state={state} />

      <section className="space-y-4">
        <div className="flex items-center gap-4">
          <button type="button" onClick={() => fileRef.current?.click()} className="grid size-28 shrink-0 place-items-center overflow-hidden rounded-xl bg-stone-100 ring-1 ring-stone-300 dark:bg-stone-800 dark:ring-stone-700" aria-label="Escolher foto">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {preview && !removeImage ? <img src={preview} alt="" className="size-full object-cover" /> : <ImagePlus className="size-8 text-stone-400" aria-hidden />}
          </button>
          <div className="space-y-2 text-sm">
            <button type="button" onClick={() => fileRef.current?.click()} className="h-11 rounded-lg px-4 font-medium ring-1 ring-stone-300 dark:ring-stone-700">{preview && !removeImage ? 'Trocar foto' : 'Escolher foto'}</button>
            {preview && !removeImage && combo.imageUrl && <button type="button" onClick={() => setRemoveImage(true)} className="block text-red-600 underline">Remover foto</button>}
          </div>
          <input ref={fileRef} type="file" name="photo" accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1}
            onChange={e => { const file = e.target.files?.[0]; if (file) { setPreview(URL.createObjectURL(file)); setRemoveImage(false); } }} />
          {removeImage && <input type="hidden" name="removeImage" value="1" />}
        </div>
        <Field label="Nome do combo" name="name" defaultValue={combo.name} placeholder="Ex.: Combo X-Burguer" state={state} required maxLength={80} />
        <div>
          <label htmlFor="c-description" className="mb-1.5 block text-sm font-medium">Descrição</label>
          <textarea id="c-description" name="description" rows={2} maxLength={500} defaultValue={state?.values?.description ?? combo.description}
            placeholder="Ex.: Lanche + batata frita + bebida" className="block w-full rounded-lg border-0 bg-white px-3 py-2 ring-1 ring-inset ring-stone-300 dark:bg-stone-900 dark:ring-stone-700" />
        </div>
        <div>
          <label htmlFor="c-category" className="mb-1.5 block text-sm font-medium">Categoria</label>
          <select id="c-category" name="categoryId" defaultValue={combo.categoryId ?? categories[0]?.id} className={inputClass}>
            {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {err(f.categoryId)}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">Etapas do combo</h2>
        <p className="text-sm text-stone-600 dark:text-stone-400">Em cada etapa o cliente escolhe entre os produtos marcados. Coloque um valor a mais quando a troca for mais cara (ex.: suco no lugar do refrigerante). Item fixo (ex.: batata): crie uma etapa com um produto só, que já vem marcado para o cliente.</p>
        {steps.map((s, i) => (
          <div key={s.key} className="space-y-3 rounded-xl p-4 ring-1 ring-stone-300 dark:ring-stone-700" data-testid={`etapa-${i + 1}`}>
            <div className="flex items-end gap-2">
              <label className="min-w-0 flex-1 text-sm font-medium">Etapa {i + 1}
                <input name={`steps.${i}.name`} value={s.name} onChange={e => set(s.key, { name: e.target.value })} list="sugestoes-etapa" maxLength={60} className={cn(inputClass, 'mt-1')} />
              </label>
              <button type="button" onClick={() => setSteps(steps.filter(x => x.key !== s.key))} aria-label={`Remover etapa ${i + 1}`} className="grid size-11 shrink-0 place-items-center rounded-lg text-stone-500 ring-1 ring-stone-300 hover:text-red-600 dark:ring-stone-700"><Trash2 className="size-4" aria-hidden /></button>
            </div>
            <div className="flex flex-wrap gap-3 text-sm">
              <label className="flex items-center gap-2">Escolher
                <select name={`steps.${i}.min`} value={s.min} onChange={e => { const min = Number(e.target.value); set(s.key, { min, max: Math.max(min, s.max) }); }} className="h-10 rounded-lg px-2 ring-1 ring-stone-300 dark:bg-stone-900 dark:ring-stone-700" aria-label={`Mínimo da etapa ${i + 1}`}>
                  {[0, 1, 2, 3].map(n => <option key={n} value={n}>{n === 0 ? 'opcional' : `pelo menos ${n}`}</option>)}
                </select>
              </label>
              <label className="flex items-center gap-2">até
                <select name={`steps.${i}.max`} value={s.max} onChange={e => set(s.key, { max: Number(e.target.value) })} className="h-10 rounded-lg px-2 ring-1 ring-stone-300 dark:bg-stone-900 dark:ring-stone-700" aria-label={`Máximo da etapa ${i + 1}`}>
                  {[1, 2, 3, 4, 5].filter(n => n >= Math.max(1, s.min)).map(n => <option key={n} value={n}>{n}</option>)}
                </select>
              </label>
            </div>
            {Object.entries(byCategory).map(([cat, list]) => (
              <fieldset key={cat}>
                <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-stone-500">{cat}</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {list.map(p => {
                    const on = s.picked.includes(p.id);
                    return (
                      <div key={p.id} className={cn('flex items-center gap-2 rounded-lg p-2 ring-1', on ? 'bg-brand-50 ring-brand-500 dark:bg-brand-700/20' : 'ring-stone-300 dark:ring-stone-700')}>
                        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-sm">
                          <input type="checkbox" name={`steps.${i}.p`} value={p.id} checked={on} onChange={() => togglePick(s, p.id)} className="size-5 accent-brand-600" />
                          <span className="min-w-0"><span className="block truncate font-medium">{p.name}</span><span className="text-xs text-stone-500">{formatCents(p.price_cents)}{p.is_available ? '' : ' · esgotado'}</span></span>
                        </label>
                        {on && (
                          <label className="flex shrink-0 items-center gap-1 text-xs text-stone-600">+ R$
                            <input name={`steps.${i}.extra.${p.id}`} value={s.extras[p.id] ?? ''} onChange={e => set(s.key, { extras: { ...s.extras, [p.id]: e.target.value } })} inputMode="decimal" placeholder="0,00" aria-label={`Valor a mais de ${p.name} na etapa ${i + 1}`} className="h-9 w-20 rounded-md px-2 text-right ring-1 ring-stone-300 dark:bg-stone-900 dark:ring-stone-700" />
                          </label>
                        )}
                      </div>
                    );
                  })}
                </div>
              </fieldset>
            ))}
          </div>
        ))}
        <datalist id="sugestoes-etapa">{SUGGESTIONS.map(x => <option key={x} value={x} />)}</datalist>
        {err(stepErr)}
        {steps.length < 6 && (
          <button type="button" onClick={() => setSteps([...steps, { key: k++, name: SUGGESTIONS.find(x => !steps.some(s => s.name === x)) ?? '', min: 1, max: 1, picked: [], extras: {} }])}
            className="inline-flex h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium text-brand-700 ring-1 ring-brand-300 hover:bg-brand-50 dark:text-brand-200 dark:ring-brand-700"><Plus className="size-4" aria-hidden />Adicionar etapa</button>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">Preço do combo</h2>
        {!canChangePrice && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Sua função não pode alterar preços.</p>}
        <div className="grid max-w-md grid-cols-2 gap-3">
          <div>
            <label htmlFor="c-price" className="mb-1.5 block text-sm font-medium">Preço do combo</label>
            <input id="c-price" name="price" inputMode="decimal" placeholder="0,00" defaultValue={state?.values?.price ?? combo.price} className={cn(inputClass, 'text-right text-lg tabular-nums', f.price && 'ring-red-500')} />
            {err(f.price)}
          </div>
          <div>
            <label htmlFor="c-compare" className="mb-1.5 block text-sm font-medium">Preço &quot;de&quot; (opcional)</label>
            <input id="c-compare" name="compareAt" inputMode="decimal" placeholder="0,00" defaultValue={state?.values?.compareAt ?? combo.compareAt} className={cn(inputClass, 'text-right tabular-nums', f.compareAt && 'ring-red-500')} />
            {err(f.compareAt)}
          </div>
        </div>
        {separate > 0 && <p className="text-sm text-stone-600 dark:text-stone-400" data-testid="separado">Comprando separado sai a partir de <strong>{formatCents(separate)}</strong>. Use esse valor no preço &quot;de&quot; para mostrar a economia.</p>}
      </section>

      {groups.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-semibold">Adicionais do combo (opcional)</h2>
          <div className="grid gap-2 sm:grid-cols-2">
            {groups.map(g => (
              <label key={g.id} className="flex min-h-12 cursor-pointer items-start gap-3 rounded-lg p-3 ring-1 ring-stone-300 has-[:checked]:bg-brand-50 has-[:checked]:ring-brand-500 dark:ring-stone-700">
                <input type="checkbox" name="groupIds" value={g.id} defaultChecked={combo.groupIds.includes(g.id)} className="mt-0.5 size-5 accent-brand-600" />
                <span className="text-sm"><span className="font-medium">{g.name}</span><span className="block text-stone-500">{g.items.length} opções</span></span>
              </label>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-2">
        <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" name="available" defaultChecked={combo.available ?? true} className="size-5 accent-brand-600" />Disponível para venda</label>
        <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" name="featured" defaultChecked={combo.featured ?? false} className="size-5 accent-brand-600" />Destaque (aparece primeiro no cardápio)</label>
      </section>

      <SubmitButton size="lg" className="w-full sm:w-auto" pendingText="Salvando…">{combo.id ? 'Salvar combo' : 'Criar combo'}</SubmitButton>
    </form>
  );
}
