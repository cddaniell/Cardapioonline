'use client';
import { useActionState } from 'react';
import { FormMessage, SubmitButton } from '@/components/ui/form';
import { tenantBillingAction } from '../comissoes/actions';

export function TenantBillingForm({ tenantId, profileId, status, profiles }: { tenantId: string; profileId: string | null; status: string | null; profiles: { id: string; name: string }[] }) {
  const [state, action] = useActionState(tenantBillingAction, undefined);
  const cls = 'h-9 w-full rounded-lg border-0 text-sm ring-1 ring-stone-300 dark:bg-stone-900 dark:ring-stone-700';
  return (
    <form action={action} className="min-w-44 space-y-1.5">
      <input type="hidden" name="tenantId" value={tenantId} />
      <label className="sr-only" htmlFor={`p-${tenantId}`}>Perfil de taxa</label>
      <select id={`p-${tenantId}`} name="profileId" defaultValue={profileId ?? ''} className={cls}>
        <option value="">Padrão da plataforma</option>
        {profiles.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      <label className="sr-only" htmlFor={`s-${tenantId}`}>Cobrança</label>
      <select id={`s-${tenantId}`} name="status" defaultValue={status === 'cortesia' ? 'cortesia' : 'ativa'} className={cls}>
        <option value="ativa">Cobrar taxa</option>
        <option value="cortesia">Isento (cortesia)</option>
      </select>
      <SubmitButton size="sm" variant="secondary">Salvar taxa</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}
