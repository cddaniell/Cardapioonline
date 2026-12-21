import { formatCents } from '@/lib/money';
import { MONTHLY_CATALOG } from '@/lib/monthly-pricing';

export function MonthlyTiers() {
  return (
    <section className="mx-auto mt-16 max-w-4xl" aria-labelledby="planos-mensais">
      <h2 id="planos-mensais" className="text-2xl font-bold tracking-tight">Planos mensais em preparação</h2>
      <p className="mt-2 text-sm text-stone-600 dark:text-stone-400">Faixas de preço por volume mensal. Contratação em breve.</p>
      <dl className="mt-5 grid gap-4 sm:grid-cols-3">
        {MONTHLY_CATALOG.tiers.map(tier => (
          <div key={tier.code} className="rounded-2xl border border-stone-200 bg-white p-5 dark:border-stone-800 dark:bg-stone-900">
            <dt className="text-sm font-semibold">{tier.label}</dt>
            <dd className="mt-2 text-2xl font-bold tabular-nums">{formatCents(tier.cents)} <span className="text-sm font-normal">/ mês</span></dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
