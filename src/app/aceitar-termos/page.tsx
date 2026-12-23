import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Logo } from '@/components/logo';
import { requireUser } from '@/server/auth/next';
import { needsTermsAcceptance } from '@/server/legal/terms';
import { getBrand } from '@/server/settings';
import { BRAND } from '@/lib/brand';
import { TERMS_UPDATED_LABEL, TERMS_VERSION } from '@/lib/legal';
import { logoutAction } from '@/app/(auth)/actions';
import { AcceptTermsForm } from './form';

export const metadata: Metadata = { title: 'Termos de uso' };

export default async function AcceptTermsPage() {
  const user = await requireUser();
  if (user.support || !needsTermsAcceptance(user.termsVersion)) redirect('/dashboard');
  const brand = await getBrand();
  const first = !user.termsVersion;
  return (
    <main className="grid min-h-dvh grid-cols-1 place-items-center px-4 py-10">
      <div className="w-full max-w-lg">
        <div className="mb-8 flex justify-center"><Logo name={brand.nome} variant={brand.nome === BRAND.nome ? 'full' : 'compact'} /></div>
        <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm sm:p-8 dark:border-stone-800 dark:bg-stone-900">
          <h1 className="text-xl font-semibold">{first ? `Olá, ${user.fullName.split(' ')[0]}. Antes de começar, leia os termos.` : 'Atualizamos os termos de uso'}</h1>
          <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">{first ? 'Para usar o painel, você precisa aceitar os termos de uso e a política de privacidade.' : `Os termos de uso e a política de privacidade mudaram em ${TERMS_UPDATED_LABEL}. Para continuar usando o painel, leia e aceite a nova versão.`}</p>
          <ul className="my-5 list-disc space-y-1.5 pl-5 text-sm text-stone-700 dark:text-stone-300">
            <li>A loja responde pelos seus produtos, preços, entregas e pelo atendimento aos clientes dela.</li>
            <li>É proibido usar o sistema para fraude, explorar falhas ou tirar vantagem de erros. Encontrou uma falha? Avise o suporte e não use.</li>
            <li>Os dados dos clientes da loja são usados só para prestar o serviço, conforme a LGPD.</li>
            <li>Mensalidade fixa pelo plano, sem taxa por pedido. Cancele quando quiser no painel.</li>
          </ul>
          <AcceptTermsForm version={TERMS_VERSION} />
          <form action={logoutAction} className="mt-4 text-center">
            <button type="submit" className="text-sm text-stone-600 underline dark:text-stone-400">Não concordo, sair</button>
          </form>
        </div>
      </div>
    </main>
  );
}
