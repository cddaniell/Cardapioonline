export const revalidate = 300;

import { Logo } from '@/components/logo';
import { getBrand } from '@/server/settings';
import { BRAND } from '@/lib/brand';

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const brand = await getBrand();
  return (
    <main className="auth-surface grid min-h-dvh grid-cols-1 place-items-center px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-8 flex justify-center"><Logo name={brand.nome} variant={brand.nome === BRAND.nome ? 'full' : 'compact'} /></div>
        <div className="auth-card rounded-2xl border border-stone-200 bg-white p-6 shadow-sm sm:p-8 dark:border-stone-800 dark:bg-graphite">{children}</div>
      </div>
    </main>
  );
}
