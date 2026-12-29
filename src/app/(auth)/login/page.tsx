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
  falhou: 'O login com Google não terminou. Se você abriu por um link dentro do WhatsApp ou do Instagram, ou pelo app instalado no iPhone, abra nextmenu.web.app direto no Chrome ou no Safari e tente de novo. Ou entre com seu e-mail e senha.',
};

export const metadata: Metadata = { title: 'Entrar' };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; senha?: string; google?: string }> }) {
  const sp = await searchParams;
  return (
    <>
      <h1 className="sr-only">Entrar</h1>
      {sp.google && <p role="alert" className="mb-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">{GOOGLE_MSG[sp.google] ?? 'Não foi possível entrar pelo Google. Tente de novo ou use seu e-mail e senha.'}</p>}
      <LoginForm next={sp.next} notice={sp.senha === 'redefinida' ? 'Senha redefinida. Entre com a nova senha.' : undefined}
        alternativa={googleConfigured() && <><OrDivider compacto>ou</OrDivider><GoogleButton href="/auth/google">Entrar com Google</GoogleButton></>} />
    </>
  );
}
