'use client';
import { useActionState } from 'react';
import { Field, FormMessage, SubmitButton } from '@/components/ui/form';
import { claimAdminAction } from './actions';

export function ClaimForm({ code }: { code: string }) {
  const [state, action] = useActionState(claimAdminAction, undefined);
  return (
    <form action={action} className="space-y-4">
      <FormMessage state={state} />
      <Field label="Código de ativação" name="code" defaultValue={code} autoComplete="off" required state={state} />
      <SubmitButton className="w-full" pendingText="Ativando…">Virar administrador</SubmitButton>
    </form>
  );
}
