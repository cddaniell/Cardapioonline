import type { Metadata } from 'next';
import { SignupForm } from '../forms';

export const metadata: Metadata = { title: 'Criar conta' };

export default function SignupPage() {
  return (
    <>
      <h1 className="text-xl font-semibold">Crie sua conta</h1>
      <p className="mb-6 mt-1 text-sm text-stone-600 dark:text-stone-400">Etapa 1 de 2. Depois você cadastra o estabelecimento.</p>
      <SignupForm />
    </>
  );
}
