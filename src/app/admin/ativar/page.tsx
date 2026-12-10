import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Logo } from '@/components/logo';
import { currentUser } from '@/server/auth/next';
import { getBrand } from '@/server/settings';
import { ClaimForm } from './form';

export const metadata: Metadata = { title: 'Ativar administrador', robots: { index: false } };

export default async function ClaimPage({ searchParams }: { searchParams: Promise<{ codigo?: string }> }) {
  const codigo = ((await searchParams).codigo ?? '').slice(0, 200);
  const user = await currentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/admin/ativar?codigo=${codigo}`)}`);
  if (user.platformRole) redirect('/admin');
  const brand = await getBrand();
  return (
    <main className="grid min-h-dvh grid-cols-1 place-items-center px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 shadow-sm sm:p-8 dark:border-stone-800 dark:bg-stone-900">
        <div className="mb-6"><Logo name={brand.nome} /></div>
        <h1 className="text-xl font-semibold">Ativar administrador da plataforma</h1>
        <p className="mb-6 mt-1 text-sm text-stone-600 dark:text-stone-400">Conta: {user.email}. Este código só funciona uma vez, enquanto a plataforma não tem administrador.</p>
        <ClaimForm code={codigo} />
      </div>
    </main>
  );
}
