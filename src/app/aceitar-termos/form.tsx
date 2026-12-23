'use client';
import Link from 'next/link';
import { useActionState } from 'react';
import { FormMessage, SubmitButton } from '@/components/ui/form';
import { acceptTermsAction } from './actions';

export function AcceptTermsForm({ version }: { version: string }) {
  const [state, action] = useActionState(acceptTermsAction, undefined);
  return (
    <form action={action} className="space-y-4" data-testid="form-aceite">
      <label className="flex items-start gap-3 rounded-xl bg-stone-50 p-4 text-sm ring-1 ring-stone-200 dark:bg-stone-950 dark:ring-stone-800">
        <input type="checkbox" name="aceite" value="1" required className="mt-0.5 size-5 shrink-0 accent-brand-600" />
        <span>Tenho 18 anos ou mais, li e aceito os <Link href="/termos" target="_blank" className="font-medium underline">termos de uso</Link> e a <Link href="/privacidade" target="_blank" className="font-medium underline">política de privacidade</Link> (versão {version}).</span>
      </label>
      <SubmitButton className="w-full" pendingText="Registrando…">Aceitar e continuar</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}
