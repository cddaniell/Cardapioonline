'use client';
import { useActionState, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Trash2 } from 'lucide-react';
import { FormMessage, SubmitButton } from '@/components/ui/form';
import type { PublicStore } from '@/server/storefront/service';
import { ItemPicker, linesTotal, toSelections, type PickedLine } from '@/components/pos/item-picker';
import { formatCents, parseMoney } from '@/lib/money';
import { addToTabAction, cancelTabAction, closeTabAction, openTabAction, removeTabItemAction, saveTablesAction, toggleTablesAction } from './actions';

const input = 'block h-11 w-full rounded-lg border-0 px-3 ring-1 ring-stone-300 dark:bg-stone-900 dark:ring-stone-700';

export function ToggleTables({ on }: { on: boolean }) {
  const [state, action] = useActionState(toggleTablesAction, undefined);
  return (
    <form action={action} className="space-y-2" data-testid="ligar-mesas">
      <input type="hidden" name="on" value={on ? '0' : '1'} />
      <SubmitButton variant={on ? 'secondary' : 'primary'}>{on ? 'Desligar mesas e comandas' : 'Ligar mesas e comandas'}</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

export function TablesEditor({ initial }: { initial: { id: string; name: string }[] }) {
  const [state, action] = useActionState(saveTablesAction, undefined);
  const [list, setList] = useState(initial.map(t => ({ ...t, key: t.id })));
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="tables" value={JSON.stringify(list.map(({ key: _k, id, name }) => (id ? { id, name } : { name })))} />
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((t, i) => (
          <li key={t.key} className="flex gap-2">
            <input aria-label={`Mesa ${i + 1}`} value={t.name} maxLength={40} onChange={e => setList(list.map(x => x.key === t.key ? { ...x, name: e.target.value } : x))} className={input} />
            <button type="button" aria-label={`Remover mesa ${i + 1}`} onClick={() => setList(list.filter(x => x.key !== t.key))} className="grid size-11 shrink-0 place-items-center rounded-lg text-stone-500 ring-1 ring-stone-300 hover:text-red-600 dark:ring-stone-700"><Trash2 className="size-4" aria-hidden /></button>
          </li>
        ))}
      </ul>
      <button type="button" onClick={() => setList([...list, { id: '', key: crypto.randomUUID(), name: `Mesa ${list.length + 1}` }])} className="inline-flex h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium ring-1 ring-stone-300 dark:ring-stone-700"><Plus className="size-4" aria-hidden />Adicionar mesa</button>
      <FormMessage state={state} />
      <SubmitButton>Salvar mesas</SubmitButton>
    </form>
  );
}

export function OpenTabForm({ tableId, tableName }: { tableId: string; tableName: string }) {
  const [state, action] = useActionState(openTabAction, undefined);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="tableId" value={tableId} />
      <input name="label" aria-label={`Nome na comanda da ${tableName} (opcional)`} placeholder="Nome (opcional)" maxLength={80} className={input} />
      <SubmitButton className="w-full">Abrir comanda</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

export function RemoveItem({ orderId, itemId, name }: { orderId: string; itemId: string; name: string }) {
  const [state, action] = useActionState(removeTabItemAction, undefined);
  return (
    <form action={action}>
      <input type="hidden" name="orderId" value={orderId} /><input type="hidden" name="itemId" value={itemId} />
      <button aria-label={`Retirar ${name}`} className="grid size-10 place-items-center rounded-lg text-red-700 hover:bg-red-50"><Trash2 className="size-4" aria-hidden /></button>
      {state?.error && <FormMessage state={state} />}
    </form>
  );
}

export function AddToTab({ store, orderId }: { store: PublicStore; orderId: string }) {
  const router = useRouter();
  const [lines, setLines] = useState<PickedLine[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const total = linesTotal(store, lines);
  function submit() {
    setMsg(null);
    start(async () => {
      const r = await addToTabAction({ orderId, items: toSelections(lines) });
      if (r.ok) { setLines([]); setMsg({ ok: true, text: r.message }); router.refresh(); }
      else { setMsg({ ok: false, text: r.error }); if (r.refresh) router.refresh(); }
    });
  }
  return (
    <div className="space-y-3">
      <ItemPicker store={store} lines={lines} setLines={setLines} />
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'rounded-lg bg-emerald-50 px-3 py-2 font-medium text-emerald-800' : 'rounded-lg bg-red-50 px-3 py-2 font-medium text-red-800'}>{msg.text}</p>}
      <button type="button" onClick={submit} disabled={pending || lines.length === 0} className="flex h-14 w-full items-center justify-center rounded-xl bg-brand-600 text-lg font-semibold text-white disabled:opacity-50">
        {pending ? 'Lançando…' : `Lançar na comanda · ${formatCents(total)}`}
      </button>
    </div>
  );
}

export function CloseTabForm({ orderId, totalCents }: { orderId: string; totalCents: number }) {
  const [state, action] = useActionState(closeTabAction, undefined);
  const [payment, setPayment] = useState('dinheiro');
  const [received, setReceived] = useState('');
  const r = parseMoney(received);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="orderId" value={orderId} />
      <fieldset className="grid grid-cols-3 gap-2"><legend className="mb-1 text-sm font-medium">Forma de pagamento</legend>
        {[['dinheiro', 'Dinheiro'], ['cartao', 'Cartão'], ['pix', 'Pix']].map(([v, l]) => (
          <label key={v} className="flex h-12 cursor-pointer items-center justify-center rounded-xl font-medium ring-1 ring-stone-300 has-[:checked]:bg-stone-900 has-[:checked]:text-white dark:ring-stone-700">
            <input type="radio" name="payment" value={v} checked={payment === v} onChange={() => setPayment(v)} className="sr-only" />{l}
          </label>
        ))}
      </fieldset>
      {payment === 'dinheiro' && (
        <label className="block text-sm font-medium">Valor recebido (opcional)
          <input name="changeFor" value={received} onChange={e => setReceived(e.target.value)} inputMode="decimal" placeholder="Ex.: 100,00" className={`mt-1 ${input}`} />
          {r && r >= totalCents && <span className="mt-1 block text-base font-semibold text-emerald-700">Troco: {formatCents(r - totalCents)}</span>}
        </label>
      )}
      <FormMessage state={state} />
      <SubmitButton className="w-full">Fechar comanda · {formatCents(totalCents)}</SubmitButton>
    </form>
  );
}

export function CancelTabForm({ orderId }: { orderId: string }) {
  const [state, action] = useActionState(cancelTabAction, undefined);
  return (
    <details className="rounded-lg ring-1 ring-red-200">
      <summary className="cursor-pointer px-3 py-2 text-sm font-medium text-red-700">Cancelar comanda</summary>
      <form action={action} className="space-y-2 p-3">
        <input type="hidden" name="orderId" value={orderId} />
        <label className="block text-sm font-medium">Motivo<input name="reason" required minLength={3} maxLength={200} className={`mt-1 ${input}`} /></label>
        <FormMessage state={state} />
        <SubmitButton variant="danger">Cancelar comanda</SubmitButton>
      </form>
    </details>
  );
}
