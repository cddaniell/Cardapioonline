export const revalidate = 300;

import { Logo } from '@/components/logo';
import { getBrand } from '@/server/settings';

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const brand = await getBrand();
  return (
    <main className="grid min-h-dvh grid-cols-1 place-items-center px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-8 flex justify-center"><Logo name={brand.nome} /></div>
        <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm sm:p-8 dark:border-stone-800 dark:bg-stone-900">{children}</div>
      </div>
    </main>
  );
}
