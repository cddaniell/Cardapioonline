'use client';
import { useActionState, useState } from 'react';
import { Field, FormMessage, SubmitButton } from '@/components/ui/form';
import { profileStateFormAction, saveProfileAction } from './actions';

export interface ProfileFormValues {
  id?: string; name: string; description: string; mode: 'fixo' | 'faixas'; base: 'subtotal' | 'total';
  rate: string; tiers: { start: string; rate: string }[]; minFee: string; maxFee: string; monthlyCap: string;
}

const EMPTY: ProfileFormValues = { name: '', description: '', mode: 'fixo', base: 'subtotal', rate: '', tiers: [{ start: '0', rate: '' }, { start: '', rate: '' }, { start: '', rate: '' }, { start: '', rate: '' }], minFee: '', maxFee: '', monthlyCap: '' };
const small = 'h-10 rounded-lg border-0 px-3 ring-1 ring-inset ring-stone-300 focus:ring-2 focus:ring-brand-500 dark:bg-stone-900 dark:ring-stone-700';

export function ProfileForm({ initial, onDone }: { initial?: ProfileFormValues; onDone?: () => void }) {
  const v = initial ?? EMPTY;
  const [state, action] = useActionState(saveProfileAction, undefined);
  const tiers = [...v.tiers, ...EMPTY.tiers].slice(0, 4);
  if (state?.ok && onDone) queueMicrotask(onDone);
  return (
    // A troca entre "fixo" e "faixas" é feita só com CSS (:has), e funciona antes do JavaScript carregar.
    <form action={action} className="group space-y-4" noValidate>
      {v.id && <input type="hidden" name="id" value={v.id} />}
      <FormMessage state={state} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Nome do perfil" name="name" defaultValue={v.name} state={state} required placeholder="Ex.: Padrão, Rede, Promocional" />
        <Field label="Descrição interna (opcional)" name="description" defaultValue={v.description} state={state} />
      </div>
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Modo de percentual</legend>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2"><input type="radio" name="mode" value="fixo" defaultChecked={v.mode === 'fixo'} className="accent-brand-600" />Percentual fixo</label>
          <label className="flex items-center gap-2"><input type="radio" name="mode" value="faixas" defaultChecked={v.mode === 'faixas'} className="accent-brand-600" />Por faixa de faturamento mensal</label>
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Calcular sobre</legend>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2"><input type="radio" name="base" value="subtotal" defaultChecked={v.base === 'subtotal'} className="accent-brand-600" />Produtos (sem taxa de entrega)</label>
          <label className="flex items-center gap-2"><input type="radio" name="base" value="total" defaultChecked={v.base === 'total'} className="accent-brand-600" />Total do pedido (com entrega)</label>
        </div>
      </fieldset>
      <Field label="Percentual (%)" name="rate" inputMode="decimal" defaultValue={v.rate} placeholder="5" className="max-w-40 group-has-[input[value=faixas]:checked]:hidden" state={state} />
      <div className="hidden group-has-[input[value=faixas]:checked]:block">
        <div>
          <p className="mb-1.5 text-sm font-medium">Faixas progressivas</p>
          <p className="mb-2 text-xs text-stone-500">Cada parte do faturamento do mês paga o percentual da faixa em que cai (como faixas de imposto). Deixe o percentual vazio para não usar a faixa.</p>
          <div className="space-y-2">
            {tiers.map((t, i) => (
              <div key={i} className="flex items-center gap-2 text-sm">
                <span className="w-24 shrink-0 text-stone-600">A partir de</span>
                {i === 0 ? <span className="w-36 shrink-0 px-3">R$ 0,00</span>
                  : <input name={`tierStart${i}`} aria-label={`Início da faixa ${i + 1} (R$)`} defaultValue={t.start} placeholder="ex.: 10000,00" inputMode="decimal" className={`${small} w-36 shrink-0`} />}
                <input name={`tierRate${i}`} aria-label={`Percentual da faixa ${i + 1}`} defaultValue={t.rate} placeholder="%" inputMode="decimal" className={`${small} w-20 shrink-0`} />
                <span>%</span>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field label="Mínimo por pedido (R$)" name="minFee" inputMode="decimal" defaultValue={v.minFee} placeholder="opcional" state={state} />
        <Field label="Máximo por pedido (R$)" name="maxFee" inputMode="decimal" defaultValue={v.maxFee} placeholder="opcional" state={state} />
        <Field label="Teto por mês (R$)" name="monthlyCap" inputMode="decimal" defaultValue={v.monthlyCap} placeholder="opcional" state={state} />
      </div>
      <SubmitButton pendingText="Salvando…">{v.id ? 'Salvar perfil' : 'Criar perfil'}</SubmitButton>
    </form>
  );
}

export function EditToggle({ initial, children }: { initial: ProfileFormValues; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return open ? (
    <div className="mt-4 border-t border-stone-200 pt-4 dark:border-stone-800">
      <ProfileForm initial={initial} />
      <button type="button" onClick={() => setOpen(false)} className="mt-2 text-sm">Fechar</button>
    </div>
  ) : <div className="flex flex-wrap items-center gap-3">{children}<button type="button" onClick={() => setOpen(true)} className="text-sm text-brand-700 hover:underline dark:text-brand-100">Editar</button></div>;
}

export function StateButton({ id, op, label, danger }: { id: string; op: 'padrao' | 'ativar' | 'desativar'; label: string; danger?: boolean }) {
  const [state, action] = useActionState(profileStateFormAction, undefined);
  return (
    <form action={action} className="inline">
      <input type="hidden" name="id" value={id} /><input type="hidden" name="op" value={op} />
      <button className={`text-sm hover:underline ${danger ? 'text-red-600' : 'text-brand-700 dark:text-brand-100'}`}>{label}</button>
      {state?.error && <span role="alert" className="ml-2 text-sm text-red-600">{state.error}</span>}
    </form>
  );
}
