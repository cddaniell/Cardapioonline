import type { Metadata } from 'next';
import { ResetPasswordForm } from '../../forms';

export const metadata: Metadata = { title: 'Nova senha', robots: { index: false } };

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <>
      <h1 className="mb-6 text-xl font-semibold">Crie uma nova senha</h1>
      <ResetPasswordForm token={token} />
    </>
  );
}
