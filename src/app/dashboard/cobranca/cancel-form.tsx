'use client';
import { useActionState } from 'react';
import { Field, FormMessage, SubmitButton } from '@/components/ui/form';
import { cancelSubscriptionAction } from './actions';

export function CancelForm({ note }: { note: string }) {
  const [state, action] = useActionState(cancelSubscriptionAction, undefined);
  return (
    <details className="mt-6 rounded-xl border border-stone-200 p-4 dark:border-stone-800" data-testid="cancelar-assinatura">
      <summary className="cursor-pointer text-sm font-medium">Cancelar assinatura</summary>
      <form action={action} className="mt-3 space-y-3" noValidate>
        <FormMessage state={state} />
        <p className="text-sm text-stone-600 dark:text-stone-400">{note} O cardápio sai do ar na hora. Seus dados continuam guardados e você pode assinar de novo quando quiser.</p>
        <Field label="Digite CANCELAR para confirmar" name="confirmar" autoComplete="off" state={state} />
        <SubmitButton variant="danger" pendingText="Cancelando…">Cancelar assinatura</SubmitButton>
      </form>
    </details>
  );
}
