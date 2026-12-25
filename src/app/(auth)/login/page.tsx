import type { Metadata } from 'next';
import { googleConfigured } from '@/server/auth/google';
import { LoginForm } from '../forms';
import { GoogleButton, OrDivider } from '@/components/google-button';

const GOOGLE_MSG: Record<string, string> = {
  vincular: 'Já existe uma conta com este e-mail, mas o e-mail ainda não foi confirmado. Entre com sua senha e ligue o Google em Minha conta.',
  outra: 'Esta conta já está ligada a outra conta do Google. Entre com a outra conta do Google ou com sua senha.',
  admin: 'A conta de administrador entra só com e-mail, senha e o código do celular.',
  bloqueado: 'Esta conta está bloqueada. Fale com o suporte.',
  indisponivel: 'O login com Google ainda não está disponível. Use seu e-mail e senha.',
};

export const metadata: Metadata = { title: 'Entrar' };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; senha?: string; google?: string }> }) {
  const sp = await searchParams;
  return (
    <>
      <h1 className="mb-6 text-xl font-semibold">Entrar</h1>
      {sp.google && <p role="alert" className="mb-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">{GOOGLE_MSG[sp.google] ?? 'Não foi possível entrar pelo Google. Tente de novo ou use seu e-mail e senha.'}</p>}
      {googleConfigured() && <><GoogleButton href="/auth/google">Entrar com Google</GoogleButton><OrDivider>ou entre com e-mail e senha</OrDivider></>}
      <LoginForm next={sp.next} notice={sp.senha === 'redefinida' ? 'Senha redefinida. Entre com a nova senha.' : undefined} />
    </>
  );
}
