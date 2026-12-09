'use client';
import { useActionState } from 'react';
import { resendVerificationAction } from '@/app/(auth)/actions';

export function VerifyEmailBanner() {
  const [state, action, pending] = useActionState(resendVerificationAction, undefined);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-brand-50 px-6 py-2 text-sm text-brand-700 dark:bg-brand-700/20 dark:text-brand-100">
      <span>Confirme seu e-mail para publicar o cardápio.</span>
      <form action={action}><button disabled={pending} className="font-medium underline">Reenviar link</button></form>
      {state && <span role="status">{state.message ?? state.error}</span>}
    </div>
  );
}
