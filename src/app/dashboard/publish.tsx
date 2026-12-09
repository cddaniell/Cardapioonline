'use client';
import { useActionState } from 'react';
import { FormMessage, SubmitButton } from '@/components/ui/form';
import { setPublishedAction } from './actions';

export function PublishToggle({ storeId, published }: { storeId: string; published: boolean }) {
  const [state, action] = useActionState(setPublishedAction, undefined);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="storeId" value={storeId} />
      <input type="hidden" name="publish" value={published ? '0' : '1'} />
      <SubmitButton variant={published ? 'secondary' : 'primary'} size="sm">{published ? 'Despublicar cardápio' : 'Publicar cardápio'}</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}
