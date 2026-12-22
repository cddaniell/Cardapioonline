'use client';

import { useActionState } from 'react';
import { FormMessage } from '@/components/ui/form';
import { marketingOptOutAction } from './actions';

export function MarketingOptOut({ token }: { token: string }) {
  const [state, action, pending] = useActionState(marketingOptOutAction, undefined);
  return <form action={action}>
    <input type="hidden" name="token" value={token} />
    <button type="submit" disabled={pending} className="mt-2 min-h-11 underline">Descadastrar de ofertas</button>
    <FormMessage state={state} />
  </form>;
}
