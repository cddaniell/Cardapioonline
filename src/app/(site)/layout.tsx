export const revalidate = 300;

import Link from 'next/link';
import { Mail, Menu, MessageCircle } from 'lucide-react';
import { Logo } from '@/components/logo';
import { ButtonLink } from '@/components/ui/button';
import { ThemeToggle } from '@/components/theme-toggle';
import { getBrand, getCompany } from '@/server/settings';
import { formatDocument } from '@/lib/cpf';
import { BRAND } from '@/lib/brand';
import { KeepCampaign } from '@/components/keep-campaign';

const NAV = [
  { href: '/funcionalidades', label: 'Funcionalidades' },
  { href: '/precos', label: 'Preços' },
  { href: '/#como-funciona', label: 'Como funciona' },
  { href: '/#perguntas', label: 'Perguntas' },
];

const footLink = 'block py-2.5 text-stone-600 transition-colors hover:text-brand-700 dark:text-stone-400 dark:hover:text-brand-100';

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const [brand, company] = await Promise.all([getBrand(), getCompany()]);
  return (
    <div className="flex min-h-dvh flex-col bg-white dark:bg-stone-950">
      <KeepCampaign />
      <header className="sticky top-0 z-30 border-b border-stone-200/70 bg-white/80 backdrop-blur-lg dark:border-stone-800/70 dark:bg-stone-950/80">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:gap-4">
          <Logo name={brand.nome} />
          <nav aria-label="Principal" className="hidden items-center gap-1 rounded-full bg-stone-100/80 p-1 text-sm ring-1 ring-stone-200/80 md:flex dark:bg-stone-900/80 dark:ring-stone-800">
            {NAV.map(n => (
              <Link key={n.href} href={n.href} className="rounded-full px-3.5 py-1.5 text-stone-700 transition-colors hover:bg-white hover:text-stone-950 hover:shadow-sm dark:text-stone-300 dark:hover:bg-stone-800 dark:hover:text-white">{n.label}</Link>
            ))}
          </nav>
          <div className="flex shrink-0 items-center gap-2">
            <span className="hidden sm:block"><ThemeToggle /></span>
            <div className="hidden sm:block"><ButtonLink href="/login" variant="ghost" size="sm">Entrar</ButtonLink></div>
            <ButtonLink href="/cadastro" size="sm" className="rounded-full shadow-sm shadow-brand-600/30">14 dias grátis</ButtonLink>
            <details className="relative md:hidden">
              <summary aria-label="Abrir menu" className="flex size-9 cursor-pointer list-none items-center justify-center rounded-lg ring-1 ring-stone-200 marker:hidden dark:ring-stone-800">
                <Menu className="size-5" aria-hidden />
              </summary>
              <nav aria-label="Menu do celular" className="absolute right-0 mt-2 w-56 space-y-1 rounded-2xl bg-white p-2 shadow-xl ring-1 ring-stone-200 dark:bg-stone-900 dark:ring-stone-800">
                {NAV.map(n => <Link key={n.href} href={n.href} className="block rounded-lg px-3 py-2.5 text-sm hover:bg-stone-100 dark:hover:bg-stone-800">{n.label}</Link>)}
                <Link href="/login" className="block rounded-lg px-3 py-2.5 text-sm font-medium hover:bg-stone-100 dark:hover:bg-stone-800">Entrar</Link>
                <div className="flex items-center justify-between rounded-lg px-3 py-1.5 text-sm"><span>Tema</span><ThemeToggle /></div>
              </nav>
            </details>
          </div>
        </div>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="relative overflow-hidden border-t border-stone-200 bg-stone-50 dark:border-stone-800 dark:bg-stone-900/40">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 pb-10 pt-14 text-sm sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_1.2fr]">
          <div>
            <Logo name={brand.nome} variant={brand.nome === BRAND.nome ? 'full' : 'compact'} />
            <p className="mt-4 max-w-xs text-stone-600 dark:text-stone-400">Cardápio digital, pedidos, vendas, pagamentos e automação para lanchonetes, pizzarias e restaurantes.</p>
            <ButtonLink href="/cadastro" size="sm" className="mt-5 rounded-full">14 dias grátis</ButtonLink>
          </div>
          <nav aria-label="Produto">
            <p className="font-semibold text-stone-900 dark:text-white">Produto</p>
            <Link href="/funcionalidades" className={footLink}>Funcionalidades</Link>
            <Link href="/precos" className={footLink}>Preços</Link>
            <Link href="/#como-funciona" className={footLink}>Como funciona</Link>
            <Link href="/login" className={footLink}>Acessar o sistema</Link>
          </nav>
          <nav aria-label="Legal">
            <p className="font-semibold text-stone-900 dark:text-white">Legal</p>
            <Link href="/termos" className={footLink}>Termos de uso</Link>
            <Link href="/termos-cliente" className={footLink}>Termos do cliente</Link>
            <Link href="/privacidade" className={footLink}>Política de privacidade</Link>
          </nav>
          <div>
            <p className="font-semibold text-stone-900 dark:text-white">Fale com a gente</p>
            {brand.whatsappSuporte && (
              <a href={`https://wa.me/${brand.whatsappSuporte}`} className={`${footLink} inline-flex items-center gap-2`}><MessageCircle className="size-4" aria-hidden />WhatsApp</a>
            )}
            {brand.emailSuporte && (
              <a href={`mailto:${brand.emailSuporte}`} className={`${footLink} inline-flex items-center gap-2 break-all`}><Mail className="size-4 shrink-0" aria-hidden />{brand.emailSuporte}</a>
            )}
            {!brand.whatsappSuporte && !brand.emailSuporte && <p className="text-stone-600 dark:text-stone-400">Pelo painel, depois de entrar.</p>}
          </div>
        </div>
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 border-t border-stone-200 px-4 py-6 text-xs text-stone-500 dark:border-stone-800 dark:text-stone-300">
          <p>© {new Date().getFullYear()} {brand.nome}. Todos os direitos reservados.{company.razaoSocial && <> {company.razaoSocial}{company.cnpj ? ` · ${company.cnpj.length === 14 ? 'CNPJ' : 'CPF'} ${formatDocument(company.cnpj)}` : ''}{company.endereco ? ` · ${company.endereco}` : ''}</>}</p>
          <p>Feito no Brasil</p>
        </div>
      </footer>
    </div>
  );
}
