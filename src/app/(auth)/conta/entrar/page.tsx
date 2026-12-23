import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { safeReturnPath } from '@/lib/legal';
import { currentCustomer } from '@/server/customers/next';
import { CustomerLoginForm } from '../forms';

export const metadata: Metadata = { title: 'Entrar para pedir', robots: { index: false } };

export default async function CustomerLoginPage({ searchParams }: { searchParams: Promise<{ voltar?: string; senha?: string; conta?: string }> }) {
  const sp = await searchParams;
  const voltar = safeReturnPath(sp.voltar);
  if (await currentCustomer()) redirect(voltar);
  const notice = sp.senha === 'redefinida' ? 'Senha criada. Entre com a nova senha.' : sp.conta === 'excluida' ? 'Sua conta foi excluída.' : undefined;
  return (
    <>
      <h1 className="text-xl font-semibold">Entre para fazer o pedido</h1>
      <p className="mb-6 mt-1 text-sm text-stone-600 dark:text-stone-400">Para pedir é preciso ter uma conta de cliente. Ainda não tem? Toque em &quot;Criar conta&quot;.</p>
      <CustomerLoginForm voltar={voltar} notice={notice} />
    </>
  );
}
