'use client';
import { useActionState, useEffect, useState, useTransition, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { FormMessage, SubmitButton } from '@/components/ui/form';
import { ItemPicker, linesTotal, toSelections, type PickedLine } from '@/components/pos/item-picker';
import type { PublicStore } from '@/server/storefront/service';
import type { ActionState } from '@/server/action';
import { formatCents } from '@/lib/money';
import {
  addItemsAction, setAddressAction, setCustomerAction, setItemNoteAction, setPaymentAction, setQuantityAction, setValuesAction,
} from '../edit-actions';

type Act = (s: ActionState, f: FormData) => Promise<ActionState>;
const input = 'h-12 w-full rounded-lg border-0 px-3 ring-1 ring-stone-300 dark:bg-stone-950 dark:ring-stone-700';

/** Formulário de edição: manda pedido + versão vista; se outra pessoa salvou antes, mostra o aviso e atualiza a tela. */
function EditForm({ action, id, version, children, className, testId }: { action: Act; id: string; version: number; children: (s: ActionState) => ReactNode; className?: string; testId?: string }) {
  const [state, run] = useActionState(action, undefined);
  const router = useRouter();
  useEffect(() => { if (state?.error && !state.fields) router.refresh(); }, [state, router]);
  return (
    <form action={run} className={className} data-testid={testId}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="version" value={version} />
      {/* Quando o pedido muda (aqui ou por outra pessoa), os campos recomeçam com os valores atuais. */}
      <div key={version}>{children(state)}</div>
      <Msg s={state} />
    </form>
  );
}

const Msg = ({ s }: { s: ActionState }) => s?.message || (s?.error && !s.fields) ? <div className="mt-2" data-testid="msg-edicao"><FormMessage state={s} /></div> : null;
const FieldErr = ({ s, k }: { s: ActionState; k: string }) => s?.fields?.[k] ? <p className="text-sm text-red-700">{s.fields[k]}</p> : null;

/** − / + / remover de um item já no pedido. */
export function ItemQty({ id, version, itemId, quantity, name }: { id: string; version: number; itemId: string; quantity: number; name: string }) {
  const btn = 'grid size-11 place-items-center rounded-lg ring-1 ring-stone-300 hover:bg-stone-100 disabled:opacity-40 dark:ring-stone-700 dark:hover:bg-stone-800';
  return (
    <EditForm action={setQuantityAction} id={id} version={version} className="mt-2" testId="item-quantidade">
      {s => <>
        <input type="hidden" name="itemId" value={itemId} />
        <div className="flex items-center gap-2">
          <button name="quantity" value={quantity - 1} disabled={quantity <= 1} aria-label={`Diminuir ${name}`} className={btn}><Minus className="size-4" aria-hidden /></button>
          <span className="w-8 text-center font-semibold tabular-nums">{quantity}</span>
          <button name="quantity" value={quantity + 1} disabled={quantity >= 50} aria-label={`Aumentar ${name}`} className={btn}><Plus className="size-4" aria-hidden /></button>
          <button name="quantity" value={0} aria-label={`Tirar ${name} do pedido`} className={`${btn} ml-auto text-red-700`}><Trash2 className="size-4" aria-hidden /></button>
        </div>
      </>}
    </EditForm>
  );
}

export function ItemNote({ id, version, itemId, notes }: { id: string; version: number; itemId: string; notes: string }) {
  return (
    <details className="mt-1 pl-6">
      <summary className="cursor-pointer text-sm font-medium text-brand-700 dark:text-brand-100">{notes ? 'Mudar observação' : 'Pôr observação'}</summary>
      <EditForm action={setItemNoteAction} id={id} version={version} className="mt-2 space-y-2">
        {s => <>
          <input type="hidden" name="itemId" value={itemId} />
          <input name="notes" maxLength={140} defaultValue={notes} placeholder="Ex.: sem cebola" aria-label="Observação do item" className={input} />
          <FieldErr s={s} k="notes" />
          <SubmitButton size="md" pendingText="Salvando…">Salvar observação</SubmitButton>
          </>}
      </EditForm>
    </details>
  );
}

/** Acrescentar itens com o mesmo seletor do PDV. */
export function AddItems({ id, version, store }: { id: string; version: number; store: PublicStore }) {
  const router = useRouter();
  const [lines, setLines] = useState<PickedLine[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  function submit() {
    setMsg(null);
    start(async () => {
      const r = await addItemsAction({ id, version, items: toSelections(lines) });
      if (r.ok) { setLines([]); setMsg({ ok: true, text: r.message }); router.refresh(); }
      else { setMsg({ ok: false, text: r.error }); if (r.refresh) router.refresh(); }
    });
  }
  return (
    <div className="space-y-3">
      <ItemPicker store={store} lines={lines} setLines={setLines} />
      {msg && <p role={msg.ok ? 'status' : 'alert'} data-testid="msg-edicao" className={msg.ok ? 'rounded-lg bg-emerald-50 px-3 py-2 font-medium text-emerald-800' : 'rounded-lg bg-red-50 px-3 py-2 font-medium text-red-800'}>{msg.text}</p>}
      <button type="button" onClick={submit} disabled={pending || lines.length === 0} className="flex h-14 w-full items-center justify-center rounded-xl bg-brand-600 text-lg font-semibold text-white disabled:opacity-50">
        {pending ? 'Adicionando…' : `Adicionar ao pedido · ${formatCents(linesTotal(store, lines))}`}
      </button>
    </div>
  );
}

const cents = (c: number) => c ? (c / 100).toFixed(2).replace('.', ',') : '';

export function ValuesForm({ id, version, discountCents, surchargeCents, deliveryFeeCents, delivery }: { id: string; version: number; discountCents: number; surchargeCents: number; deliveryFeeCents: number; delivery: boolean }) {
  return (
    <EditForm action={setValuesAction} id={id} version={version} className="space-y-3" testId="form-valores">
      {s => <>
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm font-medium">Desconto (R$)<input name="discount" inputMode="decimal" defaultValue={s?.values?.discount ?? cents(discountCents)} placeholder="0,00" className={`${input} mt-1`} /></label>
          <label className="block text-sm font-medium">Acréscimo (R$)<input name="surcharge" inputMode="decimal" defaultValue={s?.values?.surcharge ?? cents(surchargeCents)} placeholder="0,00" className={`${input} mt-1`} /></label>
          {delivery && <label className="col-span-2 block text-sm font-medium">Taxa de entrega (R$)<input name="deliveryFee" inputMode="decimal" defaultValue={s?.values?.deliveryFee ?? (deliveryFeeCents / 100).toFixed(2).replace('.', ',')} className={`${input} mt-1`} /></label>}
        </div>
        <FieldErr s={s} k="discount" /><FieldErr s={s} k="surcharge" /><FieldErr s={s} k="deliveryFee" />
        <label className="block text-sm font-medium">Motivo (fica no histórico)
          <input name="reason" required minLength={3} maxLength={200} defaultValue={s?.values?.reason} placeholder="Ex.: cliente fiel, embalagem extra" className={`${input} mt-1`} />
        </label>
        <FieldErr s={s} k="reason" />
        <SubmitButton size="md" pendingText="Salvando…">Salvar valores</SubmitButton>
      </>}
    </EditForm>
  );
}

export function PaymentForm({ id, version, payment, changeForCents }: { id: string; version: number; payment: 'dinheiro' | 'cartao' | 'pix'; changeForCents: number | null }) {
  const [p, setP] = useState(payment);
  return (
    <EditForm action={setPaymentAction} id={id} version={version} className="space-y-3" testId="form-pagamento">
      {s => <>
        <fieldset className="grid grid-cols-3 gap-2"><legend className="mb-1 text-sm font-medium">Forma de pagamento</legend>
          {([['dinheiro', 'Dinheiro'], ['cartao', 'Cartão'], ['pix', 'Pix']] as const).map(([v, l]) => (
            <label key={v} className="flex h-12 cursor-pointer items-center justify-center rounded-xl font-medium ring-1 ring-stone-300 has-[:checked]:bg-stone-900 has-[:checked]:text-white dark:ring-stone-700">
              <input type="radio" name="payment" value={v} checked={p === v} onChange={() => setP(v)} className="sr-only" />{l}
            </label>
          ))}
        </fieldset>
        {p === 'dinheiro' && <label className="block text-sm font-medium">Troco para (R$, vazio = sem troco)<input name="changeFor" inputMode="decimal" defaultValue={s?.values?.changeFor ?? (changeForCents ? cents(changeForCents) : '')} className={`${input} mt-1`} /></label>}
        <FieldErr s={s} k="changeFor" />
        <SubmitButton size="md" pendingText="Salvando…">Salvar pagamento</SubmitButton>
      </>}
    </EditForm>
  );
}

export function AddressForm({ id, version, street, streetNumber, complement, reference }: { id: string; version: number; street: string; streetNumber: string; complement: string | null; reference: string | null }) {
  return (
    <EditForm action={setAddressAction} id={id} version={version} className="space-y-3" testId="form-endereco">
      {s => <>
        <div className="grid grid-cols-3 gap-3">
          <label className="col-span-2 block text-sm font-medium">Rua<input name="street" required defaultValue={s?.values?.street ?? street} className={`${input} mt-1`} /></label>
          <label className="block text-sm font-medium">Número<input name="streetNumber" required defaultValue={s?.values?.streetNumber ?? streetNumber} className={`${input} mt-1`} /></label>
        </div>
        <label className="block text-sm font-medium">Complemento<input name="complement" defaultValue={s?.values?.complement ?? complement ?? ''} className={`${input} mt-1`} /></label>
        <label className="block text-sm font-medium">Referência<input name="reference" defaultValue={s?.values?.reference ?? reference ?? ''} className={`${input} mt-1`} /></label>
        <FieldErr s={s} k="street" /><FieldErr s={s} k="streetNumber" />
        <p className="text-sm text-stone-600 dark:text-stone-400">O ponto no mapa sai (era do endereço antigo). O bairro e a taxa não mudam aqui.</p>
        <SubmitButton size="md" pendingText="Salvando…">Salvar endereço</SubmitButton>
      </>}
    </EditForm>
  );
}

export function CustomerForm({ id, version, name, phone, notes }: { id: string; version: number; name: string; phone: string | null; notes: string }) {
  return (
    <EditForm action={setCustomerAction} id={id} version={version} className="space-y-3" testId="form-cliente">
      {s => <>
        <label className="block text-sm font-medium">Nome<input name="name" required defaultValue={s?.values?.name ?? name} className={`${input} mt-1`} /></label>
        <FieldErr s={s} k="name" />
        <label className="block text-sm font-medium">Telefone com DDD<input name="phone" inputMode="tel" defaultValue={s?.values?.phone ?? phone ?? ''} className={`${input} mt-1`} /></label>
        <FieldErr s={s} k="phone" />
        <label className="block text-sm font-medium">Observação do pedido<input name="notes" maxLength={280} defaultValue={s?.values?.notes ?? notes} className={`${input} mt-1`} /></label>
        <SubmitButton size="md" pendingText="Salvando…">Salvar cliente</SubmitButton>
      </>}
    </EditForm>
  );
}
