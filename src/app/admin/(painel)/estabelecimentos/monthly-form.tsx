'use client';

import { useActionState } from 'react';
import { Field, FormMessage, SubmitButton } from '@/components/ui/form';
import { MONTHLY_PLANS } from '@/lib/monthly-pricing';
import { formatCents } from '@/lib/money';
import { monthlySubscriptionAction } from './monthly-actions';

export function MonthlySubscriptionForm({ tenantId, hasRequest }: { tenantId: string; hasRequest: boolean }) {
  const [state, action] = useActionState(monthlySubscriptionAction, undefined);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="tenantId" value={tenantId} />
      <input type="hidden" name="action" value={hasRequest ? 'check' : 'create'} />
      {!hasRequest && <>
        <label className="block text-sm font-medium">Plano
          <select name="planCode" className="mt-1 block h-11 w-full rounded-lg border border-stone-300 bg-white px-3 dark:border-stone-700 dark:bg-stone-900">
            {MONTHLY_PLANS.map(plan => <option key={plan.code} value={plan.code}>{plan.name} · {formatCents(plan.cents)} / mês</option>)}
          </select>
        </label>
        <Field label="ID do cliente na conta Asaas da plataforma" name="customerId" state={state} required />
        <Field label="Primeiro vencimento" name="dueDate" type="date" state={state} required />
        <label className="flex items-start gap-3 text-sm"><input type="checkbox" name="agreement" className="mt-1" required />O estabelecimento aceitou o valor e a cobrança mensal por boleto.</label>
      </>}
      <SubmitButton variant={hasRequest ? 'secondary' : 'primary'}>{hasRequest ? 'Consultar no Asaas' : 'Criar mensalidade no Asaas'}</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}
