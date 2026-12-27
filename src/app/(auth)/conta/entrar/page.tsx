import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { safeReturnPath } from '@/lib/legal';
import { currentCustomer } from '@/server/customers/next';
import { googleConfigured } from '@/server/auth/google';
import { GoogleButton, OrDivider } from '@/components/google-button';
import { CustomerLoginForm } from '../forms';

export const metadata: Metadata = { title: 'Entrar para pedir', robots: { index: false } };

export default async function CustomerLoginPage({ searchParams }: { searchParams: Promise<{ voltar?: string; senha?: string; conta?: string; google?: string }> }) {
  const sp = await searchParams;
  const voltar = safeReturnPath(sp.voltar);
  if (await currentCustomer()) redirect(voltar);
  const notice = sp.senha === 'redefinida' ? 'Senha criada. Entre com a nova senha.' : sp.conta === 'excluida' ? 'Sua conta foi excluída.' : undefined;
  const googleMsg = sp.google ? ({
    outra: 'Esta conta já está ligada a outra conta do Google. Use a outra conta do Google.',
    bloqueado: 'Esta conta está bloqueada. Fale com o suporte da plataforma.',
    indisponivel: 'O login com Google ainda não está disponível. Use seu e-mail e senha.',
  } as Record<string, string>)[sp.google] ?? 'Não foi possível entrar pelo Google. Tente de novo ou use seu e-mail e senha.' : null;
  return (
    <>
      {googleMsg && <p role="alert" className="mb-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">{googleMsg}</p>}
      <h1 className="sr-only">Entre para fazer o pedido</h1>
      <CustomerLoginForm voltar={voltar} notice={notice} alternativa={googleConfigured() && <><OrDivider compacto>ou</OrDivider><GoogleButton href={`/auth/google?para=cliente&voltar=${encodeURIComponent(voltar)}`}>Continuar com Google</GoogleButton></>} />
    </>
  );
}
