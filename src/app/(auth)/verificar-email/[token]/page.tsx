import type { Metadata } from 'next';
import { ButtonLink } from '@/components/ui/button';
import { verifyEmail } from '../../actions';

export const metadata: Metadata = { title: 'Confirmação de e-mail', robots: { index: false } };

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const ok = await verifyEmail((await params).token);
  return (
    <div className="space-y-4 text-center">
      <h1 className="text-xl font-semibold">{ok ? 'E-mail confirmado' : 'Link inválido ou expirado'}</h1>
      <p className="text-sm text-stone-600 dark:text-stone-400">{ok ? 'Obrigado. Sua conta está confirmada.' : 'Entre na sua conta e peça um novo link de confirmação.'}</p>
      <ButtonLink href="/dashboard" className="w-full">Ir para o painel</ButtonLink>
    </div>
  );
}
