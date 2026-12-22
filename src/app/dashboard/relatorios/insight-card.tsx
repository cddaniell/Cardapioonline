'use client';
import { useActionState } from 'react';
import { Card } from '@/components/ui/card';
import { FormMessage, SubmitButton } from '@/components/ui/form';
import { analyzeReportAction } from './actions';

export function InsightCard({ period }: { period: string }) {
  const [state, action] = useActionState(analyzeReportAction, undefined);
  return <Card className="mb-6 space-y-3">
    <h2 className="text-lg font-semibold">Análise de vendas com IA</h2>
    <p className="text-sm text-stone-600 dark:text-stone-300">A análise usa os números agregados do período selecionado.</p>
    <form action={action}>
      <input type="hidden" name="period" value={period} />
      <SubmitButton variant="secondary" pendingText="Analisando vendas…">Gerar análise</SubmitButton>
    </form>
    <FormMessage state={state} />
    {state && 'summary' in state && <div role="status" className="space-y-2 text-sm">
      <p>{state.summary}</p>
      <ul className="list-disc space-y-1 pl-5">{state.actions.map((entry, index) => <li key={index}>{entry}</li>)}</ul>
    </div>}
  </Card>;
}
