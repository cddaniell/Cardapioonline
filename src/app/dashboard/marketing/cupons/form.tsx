'use client';

import { useActionState } from 'react';
import { Field, FormMessage, SubmitButton } from '@/components/ui/form';
import { couponAction } from './actions';

export function CouponForm({ id }: { id?: string }) {
  const [state, action] = useActionState(couponAction, undefined);
  return <form action={action} className="space-y-3">
    <input type="hidden" name="operation" value={id ? 'disable' : 'create'} />
    {id ? <>
      <input type="hidden" name="id" value={id} />
      <SubmitButton size="sm" variant="secondary">Desativar</SubmitButton>
    </> : <>
      <Field label="Código" name="code" required maxLength={24} state={state} />
      <Field label="Desconto em reais" name="discount" inputMode="decimal" required state={state} />
      <Field label="Valor mínimo em produtos" name="minimum" inputMode="decimal" required state={state} />
      <Field label="Limite total de pedidos" name="max" type="number" min={1} max={100000} required state={state} />
      <Field label="Último dia válido (opcional)" name="expires" type="date" state={state} />
      <SubmitButton>Criar cupom</SubmitButton>
    </>}
    <FormMessage state={state} />
  </form>;
}
