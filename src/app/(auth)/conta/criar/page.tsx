import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { safeReturnPath } from '@/lib/legal';
import { currentCustomer } from '@/server/customers/next';
import { googleConfigured } from '@/server/auth/google';
import { GoogleButton, OrDivider } from '@/components/google-button';
import { CustomerSignupForm } from '../forms';

export const metadata: Metadata = { title: 'Criar conta de cliente', robots: { index: false } };

export default async function CustomerSignupPage({ searchParams }: { searchParams: Promise<{ voltar?: string }> }) {
  const voltar = safeReturnPath((await searchParams).voltar);
  if (await currentCustomer()) redirect(voltar);
  return (
    <>
      <h1 className="text-xl font-semibold">Crie sua conta para pedir</h1>
      <p className="mb-6 mt-1 text-sm text-stone-600 dark:text-stone-400">É rápido e vale para todas as lojas. Seus dados ficam guardados para os próximos pedidos.</p>
      {googleConfigured() && <><GoogleButton href={`/auth/google?para=cliente&voltar=${encodeURIComponent(voltar)}`}>Continuar com Google</GoogleButton><OrDivider>ou crie com e-mail e senha</OrDivider></>}
      <CustomerSignupForm voltar={voltar} />
    </>
  );
}
