import type { Metadata } from 'next';
import { CustomerResetRequestForm } from '../forms';

export const metadata: Metadata = { title: 'Esqueci a senha', robots: { index: false } };

export default function CustomerResetRequestPage() {
  return (
    <>
      <h1 className="text-xl font-semibold">Esqueci a senha</h1>
      <p className="mb-6 mt-1 text-sm text-stone-600 dark:text-stone-400">Mandamos um link para o e-mail da sua conta de cliente.</p>
      <CustomerResetRequestForm />
    </>
  );
}
