import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { openPending, pendingCookie } from '@/server/auth/google';
import { GoogleCustomerSignupForm } from '../forms';

export const metadata: Metadata = { title: 'Completar conta de cliente', robots: { index: false } };

export default async function GoogleCustomerSignupPage() {
  const g = openPending((await cookies()).get(pendingCookie)?.value, 'cliente');
  if (!g) redirect('/conta/criar');
  return (
    <>
      <h1 className="text-xl font-semibold">Falta pouco</h1>
      <p className="mb-2 mt-1 text-sm text-stone-600 dark:text-stone-400">Você entrou com o Google. Confira seu nome, informe o WhatsApp e aceite os termos.</p>
      <p className="mb-6 rounded-xl bg-stone-100 px-3 py-2 text-sm dark:bg-stone-800">Conta Google: <strong>{g.email}</strong></p>
      <GoogleCustomerSignupForm name={g.name} />
    </>
  );
}
