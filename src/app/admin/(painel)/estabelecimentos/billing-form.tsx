'use client';
import { useActionState } from 'react';
import { FormMessage, SubmitButton } from '@/components/ui/form';
import { courtesyAction } from './billing-actions';

/** Liga ou desliga a cortesia (isento da mensalidade). */
export function CourtesyForm({ tenantId, courtesy }: { tenantId: string; courtesy: boolean }) {
  const [state, action] = useActionState(courtesyAction, undefined);
  return (
    <form action={action} className="min-w-44 space-y-1.5">
      <input type="hidden" name="tenantId" value={tenantId} />
      <input type="hidden" name="on" value={courtesy ? '0' : '1'} />
      <SubmitButton size="sm" variant="secondary">{courtesy ? 'Tirar cortesia' : 'Dar cortesia (isento)'}</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}
