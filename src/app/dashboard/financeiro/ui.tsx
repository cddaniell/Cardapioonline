'use client';
import { useActionState, useEffect, useRef, useState } from 'react';
import { Check, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { Field, FormMessage, SubmitButton } from '@/components/ui/form';
import { Button } from '@/components/ui/button';
import { EXPENSE_CATEGORIES, type ExpenseCategory } from '@/lib/finance-validation';
import { centsToInput } from '@/lib/money';
import { expenseOpAction, saveExpenseAction } from './actions';

export interface ExpenseView { id: string; description: string; category: ExpenseCategory; amount_cents: number; due_date: string; paid_on: string | null }

/** Formulário de despesa: novo ou edição. Fecha sozinho depois de salvar. */
export function ExpenseForm({ today, edit, onDone }: { today: string; edit?: ExpenseView | null; onDone?: () => void }) {
  const [state, action] = useActionState(saveExpenseAction, undefined);
  const [paid, setPaid] = useState(edit ? !!edit.paid_on : false);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state?.ok) { form.current?.reset(); setPaid(false); onDone?.(); } }, [state, onDone]);
  const err = state?.fields?.category;
  return (
    <form ref={form} action={action} data-testid="form-despesa" className="grid gap-3 sm:grid-cols-2">
      {edit && <input type="hidden" name="id" value={edit.id} />}
      <Field label="Descrição" name="description" state={state} defaultValue={edit?.description} placeholder="Ex.: Pão de hambúrguer (100 un.)" maxLength={120} className="sm:col-span-2" />
      <div>
        <label htmlFor="f-category" className="mb-1.5 block text-sm font-medium">Categoria</label>
        <select id="f-category" name="category" defaultValue={state?.values?.category ?? edit?.category ?? 'insumos'}
          className="block h-11 w-full rounded-lg border-0 bg-white px-3 ring-1 ring-inset ring-stone-300 dark:bg-stone-900 dark:ring-stone-700">
          {(Object.keys(EXPENSE_CATEGORIES) as ExpenseCategory[]).map(c => <option key={c} value={c}>{EXPENSE_CATEGORIES[c]}</option>)}
        </select>
        {err && <p className="mt-1 text-sm text-red-600">{err}</p>}
      </div>
      <Field label="Valor (R$)" name="amount" state={state} defaultValue={edit ? centsToInput(edit.amount_cents) : undefined} inputMode="decimal" placeholder="150,00" />
      <Field label="Vencimento ou data da compra" name="dueDate" type="date" state={state} defaultValue={edit?.due_date ?? today} />
      <div className="flex flex-col justify-end gap-2">
        <label className="flex h-11 items-center gap-2"><input type="checkbox" name="paid" checked={paid} onChange={e => setPaid(e.target.checked)} className="size-5 accent-brand-600" />Já está paga</label>
      </div>
      {paid && <Field label="Paga em" name="paidOn" type="date" state={state} defaultValue={edit?.paid_on ?? today} />}
      <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
        <SubmitButton pendingText="Salvando…">{edit ? 'Salvar despesa' : 'Lançar despesa'}</SubmitButton>
        {onDone && edit && <Button type="button" variant="secondary" onClick={onDone}>Cancelar</Button>}
      </div>
      <div className="sm:col-span-2"><FormMessage state={state} /></div>
    </form>
  );
}

export function NewExpense({ today }: { today: string }) {
  const [open, setOpen] = useState(false);
  if (!open) return <Button type="button" onClick={() => setOpen(true)}><Plus className="size-4" aria-hidden />Lançar despesa</Button>;
  return <div className="w-full rounded-xl p-4 ring-1 ring-stone-200 dark:ring-stone-800"><ExpenseForm today={today} onDone={() => setOpen(false)} /></div>;
}

const iconBtn = 'inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium ring-1 ring-stone-300 hover:bg-stone-50 dark:ring-stone-700 dark:hover:bg-stone-800';

export function ExpenseActions({ e, today }: { e: ExpenseView; today: string }) {
  const [state, action] = useActionState(expenseOpAction, undefined);
  const [editing, setEditing] = useState(false);
  if (editing) return <div className="mt-3 w-full"><ExpenseForm today={today} edit={e} onDone={() => setEditing(false)} /></div>;
  return (
    <form action={action} className="flex flex-wrap items-center gap-1.5">
      <input type="hidden" name="id" value={e.id} />
      {e.paid_on
        ? <button name="op" value="reabrir" className={iconBtn} title="Voltar para a pagar"><RotateCcw className="size-4" aria-hidden />Reabrir</button>
        : <button name="op" value="pagar" className={iconBtn}><Check className="size-4" aria-hidden />Paguei</button>}
      <button type="button" onClick={() => setEditing(true)} className={iconBtn} aria-label={`Editar ${e.description}`}><Pencil className="size-4" aria-hidden /></button>
      <button name="op" value="apagar" className={iconBtn} aria-label={`Apagar ${e.description}`}
        onClick={ev => { if (!confirm(`Apagar a despesa "${e.description}"?`)) ev.preventDefault(); }}><Trash2 className="size-4" aria-hidden /></button>
      {state?.error && <p role="alert" className="w-full text-sm text-red-600">{state.error}</p>}
    </form>
  );
}
