export const revalidate = 300;

import Link from 'next/link';
import { Logo } from '@/components/logo';
import { ButtonLink } from '@/components/ui/button';
import { ThemeToggle } from '@/components/theme-toggle';
import { getBrand } from '@/server/settings';

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const brand = await getBrand();
  return (
    <div className="flex min-h-dvh flex-col bg-white dark:bg-stone-950">
      <header className="sticky top-0 z-30 border-b border-stone-200/80 bg-white/90 backdrop-blur dark:border-stone-800 dark:bg-stone-950/90">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4">
          <Logo name={brand.nome} />
          <nav aria-label="Principal" className="hidden items-center gap-6 text-sm md:flex">
            <Link href="/funcionalidades" className="hover:text-brand-700">Funcionalidades</Link>
            <Link href="/planos" className="hover:text-brand-700">Planos</Link>
            <Link href="/#perguntas" className="hover:text-brand-700">Perguntas</Link>
            <Link href="/#contato" className="hover:text-brand-700">Suporte</Link>
          </nav>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <ButtonLink href="/login" variant="ghost" size="sm">Entrar</ButtonLink>
            <ButtonLink href="/cadastro" size="sm">Criar conta</ButtonLink>
          </div>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="border-t border-stone-200 dark:border-stone-800">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 text-sm sm:grid-cols-3">
          <div><Logo name={brand.nome} /><p className="mt-3 text-stone-600 dark:text-stone-400">Cardápio digital, pedidos e gestão para estabelecimentos de alimentação.</p></div>
          <nav aria-label="Produto" className="space-y-2"><p className="font-medium">Produto</p>
            <Link href="/funcionalidades" className="block text-stone-600 hover:underline dark:text-stone-400">Funcionalidades</Link>
            <Link href="/planos" className="block text-stone-600 hover:underline dark:text-stone-400">Planos</Link>
            <Link href="/login" className="block text-stone-600 hover:underline dark:text-stone-400">Acessar o sistema</Link></nav>
          <nav aria-label="Legal" className="space-y-2"><p className="font-medium">Legal</p>
            <Link href="/termos" className="block text-stone-600 hover:underline dark:text-stone-400">Termos de uso</Link>
            <Link href="/privacidade" className="block text-stone-600 hover:underline dark:text-stone-400">Política de privacidade</Link></nav>
        </div>
        <p className="pb-8 text-center text-xs text-stone-500">© {new Date().getFullYear()} {brand.nome}</p>
      </footer>
    </div>
  );
}
