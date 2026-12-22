'use client';

import { useActionState } from 'react';
import { Field, FormMessage, SubmitButton } from '@/components/ui/form';
import { saveLoyaltyAction } from './actions';

export function LoyaltyForm({ enabled, unit }: { enabled: boolean; unit: string }) {
  const [state, action] = useActionState(saveLoyaltyAction, undefined);
  return (
    <form action={action} className="mt-4 space-y-4">
      <Field label="Valor em produtos para ganhar um ponto" name="unit" inputMode="decimal" state={state} defaultValue={unit} required />
      <label className="flex items-center gap-3"><input type="checkbox" name="enabled" defaultChecked={enabled} />Oferecer pontuação no checkout</label>
      <SubmitButton>Salvar regra</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}
