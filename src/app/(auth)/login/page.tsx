import type { Metadata } from 'next';
import { googleConfigured } from '@/server/auth/google';
import { LoginForm } from '../forms';

export const metadata: Metadata = { title: 'Entrar' };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; senha?: string; google?: string }> }) {
  const sp = await searchParams;
  return (
    <>
      <h1 className="mb-6 text-xl font-semibold">Entrar</h1>
      {sp.google && <p role="alert" className="mb-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">{sp.google === 'vincular' ? 'Entre com sua senha primeiro e vincule o Google em Minha conta.' : 'Não foi possível entrar pelo Google. Use seu e-mail e senha.'}</p>}
      {googleConfigured() && <><a href="/auth/google" className="premium-button mb-4 flex h-12 items-center justify-center gap-3 rounded-xl border border-stone-300 font-semibold dark:border-stone-700"><span aria-hidden className="text-lg font-bold text-blue-500">G</span>Entrar com Google</a><p className="mb-4 text-center text-xs text-stone-500">ou entre com e-mail e senha</p></>}
      <LoginForm next={sp.next} notice={sp.senha === 'redefinida' ? 'Senha redefinida. Entre com a nova senha.' : undefined} />
    </>
  );
}
