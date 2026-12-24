import { LogOut, Palette, UserRound } from 'lucide-react';
import { logoutAction } from '@/app/(auth)/actions';
import { ThemeToggle } from '../theme-toggle';

export function UserMenu({ name, email, accountHref }: { name: string; email: string; accountHref?: string }) {
  return (
    <div className="flex items-center gap-1">
      <div className="hidden sm:block"><ThemeToggle /></div>
      <details className="relative sm:hidden">
        <summary aria-label="Aparência" className="flex size-10 cursor-pointer list-none items-center justify-center rounded-lg hover:bg-stone-100 marker:hidden dark:hover:bg-stone-800">
          <Palette className="size-4" aria-hidden />
        </summary>
        <div className="absolute right-0 top-full z-30 mt-1 rounded-xl border border-stone-200 bg-white p-2 shadow-lg dark:border-stone-700 dark:bg-graphite"><ThemeToggle /></div>
      </details>
      {accountHref ? <>
        <a href={accountHref} title="Minha conta" className="hidden rounded-lg px-2 py-1 text-right text-sm leading-tight hover:bg-stone-100 sm:block dark:hover:bg-stone-800">
          <p className="font-medium">{name}</p>
          <p className="text-xs text-stone-600 dark:text-stone-400">{email}</p>
        </a>
        <a href={accountHref} aria-label="Minha conta" className="inline-flex size-9 items-center justify-center rounded-lg text-stone-600 hover:bg-stone-100 sm:hidden dark:text-stone-300 dark:hover:bg-stone-800"><UserRound className="size-4" aria-hidden /></a>
      </> : (
        <div className="hidden text-right text-sm leading-tight sm:block">
          <p className="font-medium">{name}</p>
          <p className="text-xs text-stone-600 dark:text-stone-400">{email}</p>
        </div>
      )}
      <form action={logoutAction}>
        <button className="inline-flex size-9 items-center justify-center rounded-lg text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800" aria-label="Sair"><LogOut className="size-4" aria-hidden /></button>
      </form>
    </div>
  );
}
