'use client';
import { useActionState, useState } from 'react';
import { ArrowDownToLine, ClipboardCheck, Settings2, Trash } from 'lucide-react';
import { FormMessage, SubmitButton } from '@/components/ui/form';
import { moveAction, trackingAction } from './actions';

const input = 'block h-11 w-full rounded-lg border-0 bg-white px-3 ring-1 ring-inset ring-stone-300 dark:bg-stone-900 dark:ring-stone-700';
const tab = 'inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium ring-1 ring-stone-300 hover:bg-stone-50 dark:ring-stone-700 dark:hover:bg-stone-800';

/** Ações de um produto: entrada, contagem, perda e configurar (ligar/desligar, mínimo). */
export function StockControls({ id, name, tracked, qty, min, canManage }: { id: string; name: string; tracked: boolean; qty: number; min: number; canManage: boolean }) {
  const [mode, setMode] = useState<null | 'entrada' | 'ajuste' | 'perda' | 'config'>(null);
  const [mState, move] = useActionState(moveAction, undefined);
  const [tState, track] = useActionState(trackingAction, undefined);
  if (!canManage) return null;
  if (!tracked) {
    return (
      <form action={track} className="flex flex-wrap items-end gap-2" aria-label={`Controlar estoque de ${name}`}>
        <input type="hidden" name="productId" value={id} /><input type="hidden" name="tracked" value="on" />
        <label className="w-28 text-sm font-medium">Tem agora<input name="qty" inputMode="numeric" className={input} placeholder="0" aria-label={`Quantidade de ${name} agora`} /></label>
        <label className="w-28 text-sm font-medium">Avisar com<input name="min" inputMode="numeric" defaultValue="5" className={input} aria-label={`Mínimo de ${name}`} /></label>
        <SubmitButton size="sm" pendingText="Ligando…">Controlar estoque</SubmitButton>
        <div className="w-full"><FormMessage state={tState} /></div>
      </form>
    );
  }
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        <button type="button" onClick={() => setMode(mode === 'entrada' ? null : 'entrada')} className={tab}><ArrowDownToLine className="size-4" aria-hidden />Entrada</button>
        <button type="button" onClick={() => setMode(mode === 'ajuste' ? null : 'ajuste')} className={tab}><ClipboardCheck className="size-4" aria-hidden />Contagem</button>
        <button type="button" onClick={() => setMode(mode === 'perda' ? null : 'perda')} className={tab}><Trash className="size-4" aria-hidden />Perda</button>
        <button type="button" onClick={() => setMode(mode === 'config' ? null : 'config')} className={tab} aria-label={`Configurar estoque de ${name}`}><Settings2 className="size-4" aria-hidden /></button>
      </div>
      {mode && mode !== 'config' && (
        <form action={move} className="flex flex-wrap items-end gap-2" data-testid={`mov-${mode}`}>
          <input type="hidden" name="productId" value={id} /><input type="hidden" name="kind" value={mode} />
          <label className="w-32 text-sm font-medium">{mode === 'entrada' ? 'Quantas chegaram' : mode === 'perda' ? 'Quantas perdeu' : 'Quantas tem'}
            <input name="qty" inputMode="numeric" className={input} defaultValue={mode === 'ajuste' ? qty : ''} autoFocus /></label>
          <label className="min-w-40 flex-1 text-sm font-medium">Observação (opcional)<input name="note" maxLength={140} className={input} placeholder={mode === 'perda' ? 'Ex.: venceu' : mode === 'entrada' ? 'Ex.: compra no atacado' : ''} /></label>
          <SubmitButton size="sm" pendingText="Salvando…">Salvar</SubmitButton>
        </form>
      )}
      {mode === 'config' && (
        <form action={track} className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="productId" value={id} />
          <label className="w-28 text-sm font-medium">Avisar com<input name="min" inputMode="numeric" defaultValue={min} className={input} /></label>
          <label className="flex h-11 items-center gap-2 text-sm"><input type="checkbox" name="tracked" defaultChecked className="size-5 accent-brand-600" />Controlar estoque</label>
          <input type="hidden" name="qty" value={qty} />
          <SubmitButton size="sm" variant="secondary" pendingText="Salvando…">Salvar</SubmitButton>
        </form>
      )}
      <FormMessage state={mode === 'config' ? tState : mState} />
    </div>
  );
}
