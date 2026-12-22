'use client';

import { useActionState } from 'react';
import { Field, FormMessage, SubmitButton } from '@/components/ui/form';
import { createCampaignAction } from './actions';

export function CampaignForm({ groups }: { groups: { code: string; label: string; count: number }[] }) {
  const [state, action] = useActionState(createCampaignAction, undefined);
  return (
    <form action={action} className="mt-3 space-y-4">
      <Field label="Nome" name="name" state={state} maxLength={80} required />
      <label className="block text-sm font-medium">Público
        <select name="segment" className="mt-1 block h-11 w-full rounded-lg border border-stone-300 bg-white px-3 dark:border-stone-700 dark:bg-stone-900">
          {groups.map(group => <option key={group.code} value={group.code}>{group.label} ({group.count})</option>)}
        </select>
      </label>
      <label className="block text-sm font-medium">Mensagem
        <textarea name="body" maxLength={1000} rows={4} required defaultValue={state?.values?.body}
          className="mt-1 block w-full rounded-lg border border-stone-300 bg-white p-3 dark:border-stone-700 dark:bg-stone-900" />
      </label>
      <SubmitButton>Salvar rascunho</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}
