'use client';
import { useActionState } from 'react';
import { Field, FormMessage, SubmitButton } from '@/components/ui/form';
import { verifyMfaAction } from './actions';

export function MfaForm() {
  const [state, action] = useActionState(verifyMfaAction, undefined);
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormMessage state={state} />
      <Field label="Código de 6 dígitos" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required state={state} />
      <SubmitButton className="w-full">Verificar</SubmitButton>
    </form>
  );
}
