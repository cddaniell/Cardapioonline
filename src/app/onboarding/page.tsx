import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { Logo } from '@/components/logo';
import { requireAcceptedUser } from '@/server/auth/next';
import { getBrand } from '@/server/settings';
import { BRAND } from '@/lib/brand';
import { StoreForm } from './form';
import { isPlanCode } from '@/lib/monthly-pricing';
import { VerifyEmailBanner } from '@/app/dashboard/verify-banner';

export const metadata: Metadata = { title: 'Cadastre seu estabelecimento' };

export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ email?: string; plano?: string }> }) {
  const user = await requireAcceptedUser();
  const params = await searchParams;
  const mailFailed = params.email === 'falhou' && !user.emailVerified;
  const plan = isPlanCode(params.plano) ? params.plano : undefined;
  const brand = await getBrand();
  const host = (await headers()).get('host') ?? 'seusite.com.br';
  return (
    <main className="grid min-h-dvh grid-cols-1 place-items-center px-4 py-10">
      <div className="w-full max-w-lg">
        <div className="mb-8 flex justify-center"><Logo name={brand.nome} variant={brand.nome === BRAND.nome ? 'full' : 'compact'} /></div>
        {mailFailed && <div role="alert" className="mb-4 overflow-hidden rounded-xl"><VerifyEmailBanner failed /></div>}
        <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm sm:p-8 dark:border-stone-800 dark:bg-stone-900">
          <p className="text-sm text-stone-500">Etapa 2 de 3</p>
          <h1 className="mt-1 text-xl font-semibold">Olá, {user.fullName.split(' ')[0]}. Vamos criar seu estabelecimento.</h1>
          <p className="mb-6 mt-1 text-sm text-stone-600 dark:text-stone-400">Você poderá completar endereço, horários, entrega e identidade visual depois, em Configurações.</p>
          <StoreForm host={host} plan={plan} />
        </div>
      </div>
    </main>
  );
}
