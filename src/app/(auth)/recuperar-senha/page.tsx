import type { Metadata } from 'next';
import { RequestResetForm } from '../forms';

export const metadata: Metadata = { title: 'Recuperar senha' };

export default function Page() {
  return (
    <>
      <h1 className="mb-2 text-xl font-semibold">Recuperar senha</h1>
      <p className="mb-6 text-sm text-stone-600 dark:text-stone-400">Enviaremos um link para criar uma nova senha.</p>
      <RequestResetForm />
    </>
  );
}
