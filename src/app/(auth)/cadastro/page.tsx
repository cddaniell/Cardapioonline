import type { Metadata } from 'next';
import { SignupForm } from '../forms';
import { UTM_KEYS } from '@/lib/utm';
import { isPlanCode, monthlyPlan, TRIAL_DAYS } from '@/lib/monthly-pricing';

export const metadata: Metadata = { title: 'Criar conta' };

export default async function SignupPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const asked = query.plano;
  const origin = Object.fromEntries(UTM_KEYS.flatMap(k => (typeof query[k] === 'string' ? [[k, query[k].slice(0, 200)]] : [])));
  const plan = isPlanCode(asked) ? asked : undefined;
  return (
    <>
      <p className="mb-3 inline-flex rounded-full bg-brand-50 px-3 py-1 text-sm font-semibold text-brand-700 dark:bg-brand-700/20 dark:text-brand-100">{TRIAL_DAYS} dias grátis{plan ? ` · plano ${monthlyPlan(plan)?.short}` : ''}</p>
      <h1 className="text-xl font-semibold">Crie sua conta</h1>
      <p className="mb-6 mt-1 text-sm text-stone-600 dark:text-stone-400">Etapa 1 de 3. Depois você cadastra o estabelecimento e começa o teste grátis.</p>
      <SignupForm plan={plan} origin={origin} />
    </>
  );
}
