import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Logo } from '@/components/logo';
import { requireUser } from '@/server/auth/next';
import { getBrand } from '@/server/settings';
import { otpauthUri } from '@/server/auth/totp';
import { qrSvg } from '@/server/qrcode';
import { pendingSecret } from './actions';
import { MfaForm } from './form';

export const metadata: Metadata = { title: 'Verificação em duas etapas', robots: { index: false } };

export default async function MfaPage() {
  const user = await requireUser();
  if (!user.platformRole) redirect('/dashboard');
  if (user.mfaVerified) redirect('/admin');
  const brand = await getBrand();
  const secret = user.mfaEnabled ? null : await pendingSecret(user.userId);
  return (
    <main className="grid min-h-dvh grid-cols-1 place-items-center px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 shadow-sm sm:p-8 dark:border-stone-800 dark:bg-stone-900">
        <div className="mb-6"><Logo name={brand.nome} /></div>
        <h1 className="text-xl font-semibold">Verificação em duas etapas</h1>
        {secret ? (
          <div className="my-4 space-y-3 text-sm">
            <p>O painel administrativo exige MFA. Escaneie o código com um aplicativo autenticador (Google Authenticator, Microsoft Authenticator, 1Password etc.).</p>
            <div className="mx-auto size-44 rounded-lg bg-white p-1 ring-1 ring-stone-200" dangerouslySetInnerHTML={{ __html: await qrSvg(otpauthUri(secret, user.email, brand.nome)) }} />
            <p>Ou digite a chave: <code className="break-all rounded bg-stone-100 px-1 dark:bg-stone-800">{secret}</code></p>
          </div>
        ) : <p className="my-4 text-sm text-stone-600 dark:text-stone-400">Digite o código do seu aplicativo autenticador.</p>}
        <MfaForm />
      </div>
    </main>
  );
}
