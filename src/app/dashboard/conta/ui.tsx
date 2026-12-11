'use client';
import { useActionState } from 'react';
import { FormMessage, SubmitButton } from '@/components/ui/form';
import { changePasswordAction } from './actions';

const input = 'mt-1 block h-11 w-full rounded-lg border-0 px-3 ring-1 ring-stone-300 dark:bg-stone-900 dark:ring-stone-700';

export function PasswordForm() {
  const [state, action] = useActionState(changePasswordAction, undefined);
  const err = (k: string) => state?.fields?.[k] ? <span className="mt-1 block text-sm text-red-700">{state.fields[k]}</span> : null;
  return (
    <form action={action} className="space-y-3">
      <label className="block text-sm font-medium">Senha atual<input name="atual" type="password" autoComplete="current-password" className={input} />{err('atual')}</label>
      <label className="block text-sm font-medium">Nova senha (mínimo 10, com letras e números)<input name="nova" type="password" autoComplete="new-password" className={input} />{err('nova')}</label>
      <label className="block text-sm font-medium">Repita a nova senha<input name="confirma" type="password" autoComplete="new-password" className={input} />{err('confirma')}</label>
      <FormMessage state={state} />
      <SubmitButton>Trocar senha</SubmitButton>
    </form>
  );
}
