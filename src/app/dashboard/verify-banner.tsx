'use client';
import { useActionState } from 'react';
import { resendVerificationAction } from '@/app/(auth)/actions';

export function VerifyEmailBanner({ failed = false }: { failed?: boolean }) {
  const [state, action, pending] = useActionState(resendVerificationAction, undefined);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-brand-50 px-6 py-2 text-sm text-brand-700 dark:bg-brand-700/20 dark:text-brand-100">
      <span>{failed ? 'Não conseguimos enviar o e-mail de confirmação.' : 'Confirme seu e-mail para publicar o cardápio. Enviamos um link para sua caixa de entrada.'}</span>
      <form action={action}><button disabled={pending} className="font-medium underline">{pending ? 'Enviando…' : failed ? 'Tentar enviar de novo' : 'Reenviar link'}</button></form>
      {state && <span role="status">{state.message ?? state.error}</span>}
    </div>
  );
}
