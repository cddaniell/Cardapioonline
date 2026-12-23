import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { CUSTOMER_TERMS_VERSION, safeReturnPath } from '@/lib/legal';
import { needsCustomerTerms } from '@/server/customers/account';
import { currentCustomer } from '@/server/customers/next';
import { CustomerAcceptForm } from '../forms';

export const metadata: Metadata = { title: 'Termos do cliente', robots: { index: false } };

export default async function CustomerAcceptPage({ searchParams }: { searchParams: Promise<{ voltar?: string }> }) {
  const voltar = safeReturnPath((await searchParams).voltar);
  const c = await currentCustomer();
  if (!c) redirect(`/conta/entrar?voltar=${encodeURIComponent(voltar)}`);
  if (!needsCustomerTerms(c.termsVersion)) redirect(voltar);
  return (
    <>
      <h1 className="text-xl font-semibold">Atualizamos os termos do cliente</h1>
      <p className="mb-4 mt-1 text-sm text-stone-600 dark:text-stone-400">Para continuar pedindo, leia e aceite a nova versão.</p>
      <ul className="mb-6 list-disc space-y-1 pl-5 text-sm text-stone-700 dark:text-stone-300">
        <li>O pedido é feito com a loja: ela responde pelos produtos, preços, preparo e entrega.</li>
        <li>Pedido falso, trote, comprovante falso e golpe levam ao bloqueio da conta e podem ser levados à polícia.</li>
        <li>Guardamos o registro do seu aceite e dos seus pedidos como prova, pelo tempo que a lei exige.</li>
      </ul>
      <CustomerAcceptForm voltar={voltar} version={CUSTOMER_TERMS_VERSION} />
    </>
  );
}
