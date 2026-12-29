'use client';
import type { PizzaRule } from '@/lib/cart';
import { useActionState, useEffect, useRef, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { ImagePlus, LoaderCircle, Plus, Trash2 } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Field, FormMessage, SubmitButton } from '@/components/ui/form';
import { quickAction, saveCategoryAction, saveOptionGroupAction, saveProductAction, setPizzaRuleAction, templateGroupAction, bulkPriceAction } from './actions';

const inputClass = 'block w-full rounded-lg border-0 bg-white px-3 h-11 text-stone-900 ring-1 ring-inset ring-stone-300 placeholder:text-stone-400 focus:ring-2 focus:ring-brand-500 dark:bg-stone-900 dark:text-stone-100 dark:ring-stone-700';
const err = (m?: string) => m ? <p className="mt-1 text-sm text-red-600 dark:text-red-400">{m}</p> : null;

/** Aviso curto que some sozinho (resultado das ações de um toque). */
function Toast({ text, tone }: { text?: string; tone: 'ok' | 'erro' }) {
  const [shown, setShown] = useState(text);
  useEffect(() => { setShown(text); if (!text) return; const t = setTimeout(() => setShown(undefined), 3500); return () => clearTimeout(t); }, [text]);
  if (!shown) return null;
  return <p role={tone === 'erro' ? 'alert' : 'status'} className={cn('fixed inset-x-4 bottom-24 z-50 mx-auto max-w-md lg:bottom-4 rounded-xl px-4 py-3 text-center text-sm font-medium shadow-lg', tone === 'erro' ? 'bg-red-600 text-white' : 'bg-stone-900 text-white dark:bg-white dark:text-stone-900')}>{shown}</p>;
}

function QuickSubmit({ children, className, title }: { children: React.ReactNode; className?: string; title?: string }) {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending} title={title} aria-label={title} className={cn(className, pending && 'opacity-60')}>{pending ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : children}</button>;
}

const AVISO = 'cardapio:aviso';
const emit = (text: string | undefined, tone: 'ok' | 'erro') => { if (text) window.dispatchEvent(new CustomEvent(AVISO, { detail: { text, tone, at: Date.now() } })); };

/** Mostra os avisos das ações rápidas num lugar fixo (o botão pode sumir da lista, ex.: ao arquivar). */
export function ToastHost() {
  const [msg, setMsg] = useState<{ text: string; tone: 'ok' | 'erro'; at: number }>();
  useEffect(() => {
    const on = (e: Event) => setMsg((e as CustomEvent).detail);
    window.addEventListener(AVISO, on);
    return () => window.removeEventListener(AVISO, on);
  }, []);
  return <Toast key={msg?.at} text={msg?.text} tone={msg?.tone ?? 'ok'} />;
}

/** Botão de uma ação rápida (esgotar, mover, duplicar…). Funciona com um toque, sem abrir tela. */
export function Quick({ op, id, children, className, title, confirm }: { op: string; id: string; children: React.ReactNode; className?: string; title?: string; confirm?: string }) {
  async function action(form: FormData) {
    const r = await quickAction(undefined, form);
    emit(r?.error ?? r?.message, r?.error ? 'erro' : 'ok');
  }
  return (
    <form action={action} onSubmit={e => { if (confirm && !window.confirm(confirm)) e.preventDefault(); }} className="contents">
      <input type="hidden" name="op" value={op} /><input type="hidden" name="id" value={id} />
      <QuickSubmit className={className} title={title}>{children}</QuickSubmit>
    </form>
  );
}

export function AvailabilityToggle({ id, available }: { id: string; available: boolean }) {
  return (
    <Quick op={available ? 'prod-soldout' : 'prod-available'} id={id} title={available ? 'Disponível: marcar como esgotado' : 'Esgotado: marcar como disponível'}
      className={cn('inline-flex h-10 min-w-28 items-center justify-center rounded-full px-3 text-sm font-semibold ring-1 transition-colors',
        available ? 'bg-emerald-50 text-emerald-800 ring-emerald-300 dark:bg-emerald-950 dark:text-emerald-200 dark:ring-emerald-800' : 'bg-stone-100 text-stone-600 ring-stone-300 line-through dark:bg-stone-800 dark:text-stone-300 dark:ring-stone-700')}>
      {available ? 'Disponível' : 'Esgotado'}
    </Quick>
  );
}

export function CategoryForm({ category, onDone }: { category?: { id: string; name: string; description: string; kind: string; pizza_max_flavors: number }; onDone?: () => void }) {
  const [state, action] = useActionState(saveCategoryAction, undefined);
  const [kind, setKind] = useState(category?.kind ?? 'normal');
  useEffect(() => { if (state?.ok && onDone) onDone(); }, [state, onDone]);
  return (
    <form action={action} className="space-y-4" noValidate>
      {category && <input type="hidden" name="id" value={category.id} />}
      <FormMessage state={state} />
      <Field label="Nome da categoria" name="name" defaultValue={category?.name} placeholder="Ex.: Lanches, Pizzas, Bebidas" state={state} required maxLength={60} />
      <Field label="Descrição (opcional)" name="description" defaultValue={category?.description} state={state} maxLength={200} />
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Tipo</legend>
        <div className="grid grid-cols-2 gap-2">
          {[['normal', 'Normal'], ['pizza', 'Pizza (sabores)']].map(([v, l]) => (
            <label key={v} className={cn('flex h-11 cursor-pointer items-center justify-center rounded-lg text-sm font-medium ring-1', kind === v ? 'bg-brand-50 text-brand-800 ring-brand-500 dark:bg-brand-700/20 dark:text-brand-100' : 'ring-stone-300 dark:ring-stone-700')}>
              <input type="radio" name="kind" value={v} checked={kind === v} onChange={() => setKind(v)} className="sr-only" />{l}
            </label>
          ))}
        </div>
      </fieldset>
      {kind === 'pizza' && (
        <div>
          <label htmlFor="f-flavors" className="mb-1.5 block text-sm font-medium">Até quantos sabores por pizza</label>
          <select id="f-flavors" name="pizzaMaxFlavors" defaultValue={category?.pizza_max_flavors ?? 2} className={inputClass}>
            <option value="1">1 sabor (inteira)</option><option value="2">2 sabores (meio a meio)</option><option value="3">3 sabores</option><option value="4">4 sabores</option>
          </select>
          <p className="mt-1 text-sm text-stone-500 dark:text-stone-300">Cada produto desta categoria é um sabor. Cadastre os tamanhos (ex.: Broto, Média, Grande) com o mesmo nome em todos os sabores.</p>
        </div>
      )}
      {kind !== 'pizza' && <input type="hidden" name="pizzaMaxFlavors" value="2" />}
      <SubmitButton className="w-full sm:w-auto" pendingText="Salvando…">{category ? 'Salvar categoria' : 'Criar categoria'}</SubmitButton>
    </form>
  );
}

/** Formulário em gaveta (abre e fecha) para criar ou editar categoria sem sair da lista. */
export function CategoryDrawer({ category, label, className }: { category?: Parameters<typeof CategoryForm>[0]['category']; label: React.ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>{label}</button>
      {open && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/40 sm:items-center" onClick={() => setOpen(false)}>
          <div role="dialog" aria-modal="true" aria-label={category ? 'Editar categoria' : 'Nova categoria'} className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white p-5 sm:rounded-2xl dark:bg-stone-900" onClick={e => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-semibold">{category ? 'Editar categoria' : 'Nova categoria'}</h2>
              <button type="button" onClick={() => setOpen(false)} className="h-10 rounded-lg px-3 text-sm ring-1 ring-stone-300 dark:ring-stone-700">Fechar</button></div>
            <CategoryForm category={category} onDone={() => setOpen(false)} />
          </div>
        </div>
      )}
    </>
  );
}

export function PizzaRuleForm({ rule }: { rule: PizzaRule }) {
  const [state, action] = useActionState(setPizzaRuleAction, undefined);
  return (
    <form action={action} className="space-y-3">
      <FormMessage state={state} />
      <p className="text-sm text-stone-600 dark:text-stone-400">Quando o cliente escolhe mais de um sabor no mesmo tamanho, cobrar:</p>
      <div className="grid gap-2 sm:grid-cols-3">
        {[['maior', 'O sabor mais caro'], ['media', 'A média dos sabores (proporcional)'], ['fixo', 'Preço fixo: o da pizza escolhida']].map(([v, l]) => (
          <label key={v} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm ring-1 ring-stone-300 has-[:checked]:bg-brand-50 has-[:checked]:ring-brand-500 dark:ring-stone-700 dark:has-[:checked]:bg-brand-700/20">
            <input type="radio" name="rule" value={v} defaultChecked={rule === v} className="size-5 accent-brand-600" />{l}
          </label>
        ))}
      </div>
      <SubmitButton size="sm" variant="secondary" pendingText="Salvando…">Salvar regra</SubmitButton>
    </form>
  );
}

/** Reajuste de preços em massa: categoria (ou tudo), aumentar/diminuir, percentual ou valor. Pede confirmação. */
export function BulkPriceForm({ categories }: { categories: { id: string; name: string }[] }) {
  const [state, action] = useActionState(bulkPriceAction, undefined);
  const sel = 'block h-11 w-full rounded-lg border-0 bg-white px-3 ring-1 ring-inset ring-stone-300 dark:bg-stone-900 dark:ring-stone-700';
  return (
    <form action={action} data-testid="form-precos-massa" className="grid gap-3 sm:grid-cols-2"
      onSubmit={e => { if (!window.confirm('Reajustar os preços agora? Os pedidos já feitos não mudam.')) e.preventDefault(); }}>
      <label className="block text-sm font-medium">Produtos
        <select name="categoryId" defaultValue={state?.values?.categoryId ?? ''} className={`${sel} mt-1.5`}>
          <option value="">Cardápio inteiro</option>
          {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      <label className="block text-sm font-medium">O que fazer
        <select name="direction" defaultValue={state?.values?.direction ?? 'aumentar'} className={`${sel} mt-1.5`}>
          <option value="aumentar">Aumentar</option><option value="diminuir">Diminuir</option>
        </select>
      </label>
      <label className="block text-sm font-medium">Como
        <select name="mode" defaultValue={state?.values?.mode ?? 'percentual'} className={`${sel} mt-1.5`}>
          <option value="percentual">Em porcentagem (%)</option><option value="valor">Em reais (R$)</option>
        </select>
      </label>
      <Field label="Quanto" name="amount" state={state} inputMode="decimal" placeholder="Ex.: 10 (10% ou R$ 10,00)" />
      <p className="text-sm text-stone-600 sm:col-span-2 dark:text-stone-400">Vale para o preço e para cada tamanho. Adicionais não mudam. Pedidos já feitos guardam o preço da hora.</p>
      <div className="sm:col-span-2"><SubmitButton variant="secondary" pendingText="Reajustando…">Reajustar preços</SubmitButton></div>
      <div className="sm:col-span-2"><FormMessage state={state} /></div>
    </form>
  );
}

// Produto -----------------------------------------------------------------------------------

export interface ProductFormData {
  id?: string; categoryId?: string; name?: string; description?: string; price?: string; compareAt?: string; featured?: boolean; available?: boolean;
  imageUrl?: string | null; sizes: { id?: string; name: string; price: string }[]; groupIds: string[];
}

type Row = { key: number; id?: string; name: string; price: string; available?: boolean };
let rowKey = 1;

function Rows({ prefix, rows, setRows, namePlaceholder, addLabel, withAvailable }: { prefix: string; rows: Row[]; setRows: (r: Row[]) => void; namePlaceholder: string; addLabel: string; withAvailable?: boolean }) {
  // Campos controlados: o que foi digitado não se perde quando o servidor devolve um erro.
  const set = (key: number, patch: Partial<Row>) => setRows(rows.map(x => x.key === key ? { ...x, ...patch } : x));
  return (
    <div className="space-y-2">
      {rows.map((r, i) => (
        <div key={r.key} className="flex items-center gap-2">
          {r.id && <input type="hidden" name={`${prefix}.${i}.id`} value={r.id} />}
          <input aria-label={`Nome ${i + 1}`} name={`${prefix}.${i}.name`} value={r.name} onChange={e => set(r.key, { name: e.target.value })} placeholder={namePlaceholder} maxLength={60} className={cn(inputClass, 'min-w-0 flex-1')} />
          <div className="relative w-32 shrink-0">
            <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-stone-500 dark:text-stone-300">R$</span>
            <input aria-label={`Preço ${i + 1}`} name={`${prefix}.${i}.price`} value={r.price} onChange={e => set(r.key, { price: e.target.value })} inputMode="decimal" placeholder="0,00" className={cn(inputClass, 'pl-9 text-right tabular-nums')} />
          </div>
          {withAvailable && (
            <label className="flex h-11 shrink-0 items-center gap-1 text-xs" title="Disponível"><input type="checkbox" name={`${prefix}.${i}.available`} checked={r.available ?? true} onChange={e => set(r.key, { available: e.target.checked })} className="size-5 accent-brand-600" /><span className="hidden sm:inline">Disponível</span></label>
          )}
          <button type="button" onClick={() => setRows(rows.filter(x => x.key !== r.key))} aria-label={`Remover linha ${i + 1}`} className="grid size-11 shrink-0 place-items-center rounded-lg text-stone-500 ring-1 ring-stone-300 hover:text-red-600 dark:ring-stone-700 dark:text-stone-300"><Trash2 className="size-4" aria-hidden /></button>
        </div>
      ))}
      <button type="button" onClick={() => setRows([...rows, { key: rowKey++, name: '', price: '' }])} className="inline-flex h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium text-brand-700 ring-1 ring-brand-300 hover:bg-brand-50 dark:text-brand-200 dark:ring-brand-700"><Plus className="size-4" aria-hidden />{addLabel}</button>
    </div>
  );
}

export function ProductForm({ product, categories, groups, canChangePrice }: {
  product: ProductFormData; categories: { id: string; name: string; kind: string }[];
  groups: { id: string; name: string; min_choices: number; max_choices: number; items: { name: string }[] }[]; canChangePrice: boolean;
}) {
  const [state, action] = useActionState(saveProductAction, undefined);
  // O React limpa o formulário depois de enviar; remontar faz as caixas de seleção mostrarem o valor certo.
  const [round, setRound] = useState(0);
  useEffect(() => { if (state) setRound(r => r + 1); }, [state]);
  const [hasSizes, setHasSizes] = useState(product.sizes.length > 0);
  const [sizes, setSizes] = useState<Row[]>(product.sizes.length ? product.sizes.map(s => ({ ...s, key: rowKey++ })) : [{ key: rowKey++, name: '', price: '' }]);
  const [preview, setPreview] = useState<string | null>(product.imageUrl ?? null);
  const [removeImage, setRemoveImage] = useState(false);
  const [category, setCategory] = useState(product.categoryId ?? categories[0]?.id ?? '');
  const isPizza = categories.find(c => c.id === category)?.kind === 'pizza';
  const fileRef = useRef<HTMLInputElement>(null);
  const f = state?.fields ?? {};
  const fieldErr = Object.entries(f).find(([k]) => k.startsWith('sizes'))?.[1];

  useEffect(() => { if (isPizza) setHasSizes(true); }, [isPizza]);

  return (
    <form action={action} key={round} className="space-y-6" noValidate encType="multipart/form-data">
      {product.id && <input type="hidden" name="id" value={product.id} />}
      <FormMessage state={state} />

      <section className="space-y-4">
        <div>
          <span className="mb-1.5 block text-sm font-medium">Foto</span>
          <div className="flex items-center gap-4">
            <button type="button" onClick={() => fileRef.current?.click()} className="grid size-28 shrink-0 place-items-center overflow-hidden rounded-xl bg-stone-100 ring-1 ring-stone-300 dark:bg-stone-800 dark:ring-stone-700" aria-label="Escolher foto">
              {preview && !removeImage ? <img src={preview} alt="" className="size-full object-cover" /> : <ImagePlus className="size-8 text-stone-400" aria-hidden />}
            </button>
            <div className="space-y-2 text-sm">
              <button type="button" onClick={() => fileRef.current?.click()} className="h-11 rounded-lg px-4 font-medium ring-1 ring-stone-300 dark:ring-stone-700">{preview && !removeImage ? 'Trocar foto' : 'Escolher foto'}</button>
              {preview && !removeImage && product.imageUrl && <button type="button" onClick={() => setRemoveImage(true)} className="block text-red-600 underline">Remover foto</button>}
              <p className="text-stone-500 dark:text-stone-300">JPG, PNG ou WebP, até 8 MB.</p>
            </div>
          </div>
          <input ref={fileRef} type="file" name="photo" accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1}
            onChange={e => { const file = e.target.files?.[0]; if (file) { setPreview(URL.createObjectURL(file)); setRemoveImage(false); } }} />
          {removeImage && <input type="hidden" name="removeImage" value="1" />}
        </div>

        <Field label="Nome" name="name" defaultValue={product.name} placeholder={isPizza ? 'Ex.: Calabresa' : 'Ex.: X-Burguer'} state={state} required maxLength={80} />
        <div>
          <label htmlFor="f-description" className="mb-1.5 block text-sm font-medium">Descrição</label>
          <textarea id="f-description" name="description" rows={3} maxLength={500} defaultValue={state?.values?.description ?? product.description} placeholder="Ingredientes e detalhes que ajudam o cliente a escolher"
            className="block w-full rounded-lg border-0 bg-white px-3 py-2 ring-1 ring-inset ring-stone-300 focus:ring-2 focus:ring-brand-500 dark:bg-stone-900 dark:ring-stone-700" />
          {err(f.description)}
        </div>
        <div>
          <label htmlFor="f-category" className="mb-1.5 block text-sm font-medium">Categoria</label>
          <select id="f-category" name="categoryId" value={category} onChange={e => setCategory(e.target.value)} className={inputClass}>
            {categories.map(c => <option key={c.id} value={c.id}>{c.name}{c.kind === 'pizza' ? ' (pizza)' : ''}</option>)}
          </select>
          {err(f.categoryId)}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">Preço</h2>
        {!canChangePrice && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">Sua função não pode alterar preços. Você pode editar o restante.</p>}
        {!isPizza && (
          <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" checked={hasSizes} onChange={e => setHasSizes(e.target.checked)} className="size-5 accent-brand-600" />Tem tamanhos com preços diferentes (ex.: P, M, G)</label>
        )}
        {hasSizes ? (
          <>
            <input type="hidden" name="hasSizes" value="1" />
            <Rows prefix="sizes" rows={sizes} setRows={setSizes} namePlaceholder={isPizza ? 'Ex.: Grande' : 'Ex.: Médio'} addLabel="Adicionar tamanho" />
            {err(fieldErr)}
          </>
        ) : (
          <div className="max-w-48">
            <label htmlFor="f-price" className="mb-1.5 block text-sm font-medium">Preço de venda</label>
            <div className="relative">
              <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-stone-500 dark:text-stone-300">R$</span>
              <input id="f-price" name="price" inputMode="decimal" placeholder="0,00" defaultValue={state?.values?.price ?? product.price} className={cn(inputClass, 'pl-9 text-right text-lg tabular-nums', f.price && 'ring-red-500')} />
            </div>
            {err(f.price)}
            <label htmlFor="f-compare" className="mb-1.5 mt-3 block text-sm font-medium">Preço &quot;de&quot; (opcional, para promoção)</label>
            <div className="relative">
              <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-stone-500 dark:text-stone-300">R$</span>
              <input id="f-compare" name="compareAt" inputMode="decimal" placeholder="0,00" defaultValue={state?.values?.compareAt ?? product.compareAt} className={cn(inputClass, 'pl-9 text-right tabular-nums', f.compareAt && 'ring-red-500')} />
            </div>
            <p className="mt-1 text-xs text-stone-500 dark:text-stone-300">Aparece riscado na vitrine: &quot;de R$ 30,00 por R$ 25,00&quot;.</p>
            {err(f.compareAt)}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">Adicionais</h2>
        {groups.length === 0 ? <p className="text-sm text-stone-600 dark:text-stone-400">Nenhum grupo criado ainda. Crie em <a href="/dashboard/cardapio/adicionais" className="text-brand-700 underline dark:text-brand-200">Adicionais</a> (ex.: &quot;Escolha o ponto&quot;, &quot;Extras&quot;, &quot;Borda&quot;).</p> : (
          <div className="grid gap-2 sm:grid-cols-2">
            {groups.map(g => (
              <label key={g.id} className="flex min-h-12 cursor-pointer items-start gap-3 rounded-lg p-3 ring-1 ring-stone-300 has-[:checked]:bg-brand-50 has-[:checked]:ring-brand-500 dark:ring-stone-700 dark:has-[:checked]:bg-brand-700/20">
                <input type="checkbox" name="groupIds" value={g.id} defaultChecked={product.groupIds.includes(g.id)} className="mt-0.5 size-5 accent-brand-600" />
                <span className="text-sm"><span className="font-medium">{g.name}</span><span className="block text-stone-500 dark:text-stone-300">{g.min_choices > 0 ? `Obrigatório: ${g.min_choices}` : 'Opcional'} · até {g.max_choices} · {g.items.length} opções</span></span>
              </label>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-2">
        <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" name="available" defaultChecked={product.available ?? true} className="size-5 accent-brand-600" />Disponível para venda</label>
        <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" name="featured" defaultChecked={product.featured ?? false} className="size-5 accent-brand-600" />Destaque (aparece primeiro no cardápio)</label>
      </section>

      <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] -mx-4 border-t border-stone-200 bg-white/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0 dark:border-stone-800 dark:bg-stone-950/95">
        <SubmitButton size="lg" className="w-full sm:w-auto" pendingText="Salvando…">{product.id ? 'Salvar produto' : 'Criar produto'}</SubmitButton>
      </div>
    </form>
  );
}

// Adicionais --------------------------------------------------------------------------------

export function OptionGroupForm({ group }: { group?: { id: string; name: string; min_choices: number; max_choices: number; items: { id: string; name: string; price: string; available: boolean }[] } }) {
  const [state, action] = useActionState(saveOptionGroupAction, undefined);
  const [rows, setRows] = useState<Row[]>(group?.items.length ? group.items.map(i => ({ ...i, key: rowKey++ })) : [{ key: rowKey++, name: '', price: '' }]);
  const f = state?.fields ?? {};
  const itemsErr = Object.entries(f).find(([k]) => k.startsWith('items'))?.[1];
  return (
    <form action={action} className="space-y-5" noValidate>
      {group && <input type="hidden" name="id" value={group.id} />}
      <FormMessage state={state} />
      <Field label="Nome do grupo" name="name" defaultValue={group?.name} placeholder="Ex.: Escolha o ponto, Extras, Borda" state={state} required maxLength={60} />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Mínimo de escolhas" name="minChoices" type="number" min={0} max={20} inputMode="numeric" defaultValue={group?.min_choices ?? 0} hint="0 = opcional" state={state} />
        <Field label="Máximo de escolhas" name="maxChoices" type="number" min={1} max={20} inputMode="numeric" defaultValue={group?.max_choices ?? 1} state={state} />
      </div>
      <div>
        <p className="mb-2 text-sm font-medium">Opções e preço de cada uma (0,00 = grátis)</p>
        <Rows prefix="items" rows={rows} setRows={setRows} namePlaceholder="Ex.: Bacon" addLabel="Adicionar opção" withAvailable />
        {err(itemsErr)}
      </div>
      <SubmitButton size="lg" className="w-full sm:w-auto" pendingText="Salvando…">{group ? 'Salvar grupo' : 'Criar grupo'}</SubmitButton>
    </form>
  );
}

/** Botão de um modelo pronto de adicionais (lanchonete): cria o grupo com um toque. */
export function TemplateButton({ template, name, hint }: { template: string; name: string; hint: string }) {
  async function action(form: FormData) {
    const r = await templateGroupAction(undefined, form);
    emit(r?.error ?? r?.message, r?.error ? 'erro' : 'ok');
  }
  return (
    <form action={action}>
      <input type="hidden" name="template" value={template} />
      <QuickSubmit title={`Criar ${name}`} className="flex w-full min-h-14 flex-col items-start justify-center rounded-lg p-3 text-left ring-1 ring-stone-300 hover:bg-brand-50 hover:ring-brand-400 dark:ring-stone-700">
        <span className="flex items-center gap-1 font-medium"><Plus className="size-4" aria-hidden />{name}</span>
        <span className="text-xs text-stone-500 dark:text-stone-300">{hint}</span>
      </QuickSubmit>
    </form>
  );
}
