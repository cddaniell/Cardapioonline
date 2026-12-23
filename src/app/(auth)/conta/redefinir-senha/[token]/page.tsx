import type { Metadata } from 'next';
import { CustomerResetForm } from '../../forms';

export const metadata: Metadata = { title: 'Criar nova senha', robots: { index: false } };

export default async function CustomerResetPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <>
      <h1 className="mb-6 text-xl font-semibold">Criar nova senha</h1>
      <CustomerResetForm token={token} />
    </>
  );
}
