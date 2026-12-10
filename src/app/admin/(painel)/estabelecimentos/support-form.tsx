'use client';
import { useActionState, useId } from 'react';
import { FormMessage, SubmitButton } from '@/components/ui/form';
import { startSupportAction } from '../actions';

/** Entrar no painel da loja como proprietário, com motivo (fica na auditoria). */
export function SupportForm({ tenantId }: { tenantId: string }) {
  const [state, action] = useActionState(startSupportAction, undefined);
  const uid = useId();
  return (
    <form action={action} className="space-y-2" data-testid="entrar-painel">
      <input type="hidden" name="tenantId" value={tenantId} />
      <label htmlFor={`${uid}-motivo`} className="block text-sm font-medium">Motivo (fica registrado)</label>
      <input id={`${uid}-motivo`} name="reason" required minLength={5} maxLength={300} defaultValue={state?.values?.reason ?? 'Configurar a loja a pedido do dono'}
        className="h-11 w-full rounded-lg border-0 px-3 ring-1 ring-stone-300 dark:bg-stone-950 dark:ring-stone-700" />
      <SubmitButton pendingText="Entrando…">Entrar no painel da loja</SubmitButton>
      <p className="text-xs text-stone-500">Você age como proprietário por 60 minutos: cardápio, horários, entrega, pedidos, Pix, equipe. Uma faixa roxa mostra que é o modo administrador.</p>
      <FormMessage state={state} />
    </form>
  );
}
