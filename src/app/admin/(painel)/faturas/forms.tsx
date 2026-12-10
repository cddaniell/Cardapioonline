'use client';
import { useActionState, useId } from 'react';
import { FormMessage, SubmitButton } from '@/components/ui/form';
import { closeMonthAction, markPaidAction, refundFeeAction } from './actions';

const input = 'h-10 w-full rounded-lg border-0 px-3 text-sm ring-1 ring-stone-300 dark:bg-stone-900 dark:ring-stone-700';

export function CloseMonthForm({ months, labels }: { months: string[]; labels: Record<string, string> }) {
  const [state, action] = useActionState(closeMonthAction, undefined);
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <div>
        <label htmlFor="mes" className="mb-1 block text-sm font-medium">Mês</label>
        <select id="mes" name="month" defaultValue={months[0]} className={`${input} min-w-48`}>
          {months.map(m => <option key={m} value={m}>{labels[m]}</option>)}
        </select>
      </div>
      <SubmitButton pendingText="Fechando…">Fechar mês</SubmitButton>
      <div className="w-full"><FormMessage state={state} /></div>
    </form>
  );
}

export function MarkPaidForm({ invoiceId }: { invoiceId: string }) {
  const [state, action] = useActionState(markPaidAction, undefined);
  const uid = useId();
  if (state?.ok) return <FormMessage state={state} />;
  return (
    <details className="min-w-44">
      <summary className="cursor-pointer text-sm font-medium text-brand-700 dark:text-brand-100">Registrar pagamento</summary>
      <form action={action} className="mt-2 space-y-2">
        <input type="hidden" name="invoiceId" value={invoiceId} />
        <label htmlFor={uid} className="sr-only">Observação</label>
        <input id={uid} name="note" maxLength={200} placeholder="Ex.: Pix recebido em 05/01" className={input} />
        <SubmitButton size="sm">Marcar como paga</SubmitButton>
        <FormMessage state={state} />
      </form>
    </details>
  );
}

export function RefundForm({ feeId, orderNumber }: { feeId: string; orderNumber: number }) {
  const [state, action] = useActionState(refundFeeAction, undefined);
  const uid = useId();
  if (state?.ok) return <FormMessage state={state} />;
  return (
    <details className="min-w-44">
      <summary className="cursor-pointer text-sm font-medium text-red-700 dark:text-red-300">Estornar taxa</summary>
      <form action={action} className="mt-2 space-y-2">
        <input type="hidden" name="feeId" value={feeId} />
        <label htmlFor={uid} className="block text-xs">Motivo do estorno do pedido #{orderNumber}</label>
        <input id={uid} name="reason" required minLength={3} maxLength={300} placeholder="Ex.: pedido de teste" className={input} />
        <SubmitButton size="sm" variant="danger">Confirmar estorno</SubmitButton>
        <FormMessage state={state} />
      </form>
    </details>
  );
}
