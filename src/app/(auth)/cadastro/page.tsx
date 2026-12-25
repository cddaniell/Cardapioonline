import type { Metadata } from 'next';
import { SignupForm } from '../forms';
import { googleConfigured } from '@/server/auth/google';
import { GoogleButton, OrDivider } from '@/components/google-button';
import { isPlanCode, monthlyPlan, TRIAL_DAYS } from '@/lib/monthly-pricing';

export const metadata: Metadata = { title: 'Criar conta' };

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ plano?: string }> }) {
  const asked = (await searchParams).plano;
  const plan = isPlanCode(asked) ? asked : undefined;
  return (
    <>
      <p className="mb-3 inline-flex rounded-full bg-brand-50 px-3 py-1 text-sm font-semibold text-brand-700 dark:bg-brand-700/20 dark:text-brand-100">{TRIAL_DAYS} dias grátis{plan ? ` · plano ${monthlyPlan(plan)?.short}` : ''}</p>
      <h1 className="text-xl font-semibold">Crie sua conta</h1>
      <p className="mb-6 mt-1 text-sm text-stone-600 dark:text-stone-400">Etapa 1 de 3. Depois você cadastra o estabelecimento e começa o teste grátis.</p>
      {googleConfigured() && <><GoogleButton href="/auth/google">Criar conta com Google</GoogleButton><OrDivider>ou preencha seus dados</OrDivider></>}
      <SignupForm plan={plan} />
    </>
  );
}
