'use client';
import { useActionState, useId } from 'react';
import { FormMessage, SubmitButton } from '@/components/ui/form';
import { refusePrivacyAction, resolvePrivacyAction } from './actions';

export function ResolveForm({ id, kind }: { id: string; kind: 'acesso' | 'exclusao' }) {
  const [state, action] = useActionState(resolvePrivacyAction, undefined);
  const uid = useId();
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="confirmed" value="1" required className="mt-0.5 size-5" />
        <span>Confirmei com a pessoa pelo WhatsApp deste telefone{kind === 'acesso' ? ' e enviei os dados dela.' : ' e ela quer apagar os dados.'}</span>
      </label>
      <label htmlFor={`${uid}-nota`} className="block text-sm font-medium">Anotação (opcional, só a loja vê)</label>
      <input id={`${uid}-nota`} name="note" maxLength={500} className="h-11 w-full rounded-lg border-0 px-3 ring-1 ring-stone-300 dark:bg-stone-950 dark:ring-stone-700" />
      <SubmitButton variant={kind === 'exclusao' ? 'danger' : 'primary'} pendingText="Salvando…">
        {kind === 'exclusao' ? 'Apagar os dados desta pessoa' : 'Marcar como atendido'}
      </SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

export function RefuseForm({ id }: { id: string }) {
  const [state, action] = useActionState(refusePrivacyAction, undefined);
  const uid = useId();
  return (
    <details className="text-sm">
      <summary className="cursor-pointer py-2 text-stone-600 underline dark:text-stone-400">Recusar…</summary>
      <form action={action} className="space-y-2">
        <input type="hidden" name="id" value={id} />
        <label htmlFor={`${uid}-motivo`} className="block font-medium">Motivo (ex.: não consegui confirmar que o telefone é da pessoa)</label>
        <input id={`${uid}-motivo`} name="reason" required minLength={5} maxLength={500} className="h-11 w-full rounded-lg border-0 px-3 ring-1 ring-stone-300 dark:bg-stone-950 dark:ring-stone-700" />
        <SubmitButton size="sm" variant="secondary">Recusar</SubmitButton>
        <FormMessage state={state} />
      </form>
    </details>
  );
}
