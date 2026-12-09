import type { Metadata } from 'next';
import { LoginForm } from '../forms';

export const metadata: Metadata = { title: 'Entrar' };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; senha?: string }> }) {
  const sp = await searchParams;
  return (
    <>
      <h1 className="mb-6 text-xl font-semibold">Entrar</h1>
      <LoginForm next={sp.next} notice={sp.senha === 'redefinida' ? 'Senha redefinida. Entre com a nova senha.' : undefined} />
    </>
  );
}
