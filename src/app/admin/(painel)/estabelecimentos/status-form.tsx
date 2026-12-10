'use client';
import { useActionState, useState } from 'react';
import { FormMessage, SubmitButton } from '@/components/ui/form';
import { setStoreDemoAction, setTenantStatusAction } from '../actions';

export function TenantStatusForm({ tenantId, status }: { tenantId: string; status: string }) {
  const [state, action] = useActionState(setTenantStatusAction, undefined);
  const [open, setOpen] = useState(false);
  if (status === 'suspenso') {
    return (
      <form action={action}>
        <input type="hidden" name="tenantId" value={tenantId} /><input type="hidden" name="status" value="ativo" />
        <SubmitButton size="sm" variant="secondary">Reativar</SubmitButton><FormMessage state={state} />
      </form>
    );
  }
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="text-sm text-red-600 hover:underline">Suspender</button>;
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="tenantId" value={tenantId} /><input type="hidden" name="status" value="suspenso" />
      <label className="block text-xs font-medium" htmlFor={`r-${tenantId}`}>Motivo (fica na auditoria)</label>
      <input id={`r-${tenantId}`} name="reason" required minLength={5} className="h-9 w-full rounded-lg border-0 px-2 text-sm ring-1 ring-stone-300 dark:bg-stone-900 dark:ring-stone-700" />
      <div className="flex gap-2"><SubmitButton size="sm" variant="danger">Confirmar suspensão</SubmitButton>
        <button type="button" onClick={() => setOpen(false)} className="text-sm">Cancelar</button></div>
      <FormMessage state={state} />
    </form>
  );
}

/** Liga/desliga a loja de demonstração (não recebe pedidos; aparece como exemplo no site). */
export function StoreDemoForm({ storeId, slug, demo }: { storeId: string; slug: string; demo: boolean }) {
  const [state, action] = useActionState(setStoreDemoAction, undefined);
  return (
    <form action={action} className="mt-1">
      <input type="hidden" name="storeId" value={storeId} /><input type="hidden" name="demo" value={demo ? '0' : '1'} />
      <button type="submit" className="text-xs text-brand-700 underline dark:text-brand-100" aria-label={`${demo ? 'Desmarcar' : 'Marcar'} /loja/${slug} como demonstração`}>
        {demo ? 'Desmarcar demonstração' : 'Marcar como demonstração'}
      </button>
      <FormMessage state={state} />
    </form>
  );
}
