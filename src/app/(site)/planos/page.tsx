import type { Metadata } from 'next';
import { Check, Minus } from 'lucide-react';
import { publicPlans } from '@/server/plans';
import { FEATURE_LABELS } from '@/lib/features';
import { FEATURES } from '@/server/authz/catalog';
import { PlanCards } from '../plan-cards';

export const metadata: Metadata = { title: 'Planos' };
export const dynamic = 'force-dynamic';

export default async function PlansPage() {
  const plans = await publicPlans().catch(() => []);
  return (
    <div className="mx-auto max-w-6xl px-4 py-16">
      <h1 className="text-center text-4xl font-bold tracking-tight">Planos</h1>
      <p className="mb-10 mt-2 text-center text-stone-600 dark:text-stone-400">Sem comissão por pedido. Sem fidelidade.</p>
      <PlanCards plans={plans} />
      {plans.length > 0 && (
        <div className="mt-16 overflow-x-auto">
          <h2 className="mb-4 text-2xl font-semibold">Comparação completa</h2>
          <table className="w-full min-w-[640px] text-sm">
            <thead><tr className="border-b border-stone-200 dark:border-stone-800"><th className="py-3 text-left">Recurso</th>{plans.map(p => <th key={p.code} className="py-3">{p.name}</th>)}</tr></thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
              {FEATURES.map(f => (
                <tr key={f}><td className="py-2.5">{FEATURE_LABELS[f]}</td>
                  {plans.map(p => {
                    const v = p.features[f];
                    return <td key={p.code} className="py-2.5 text-center">{!v?.enabled ? <Minus className="mx-auto size-4 text-stone-400" aria-label="Não incluso" />
                      : v.limit != null ? `${v.limit}${f === 'armazenamento_mb' ? ' MB' : ''}` : <Check className="mx-auto size-4 text-emerald-600" aria-label="Incluso" />}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
