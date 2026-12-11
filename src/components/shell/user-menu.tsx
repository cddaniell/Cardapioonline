import { LogOut, UserRound } from 'lucide-react';
import { logoutAction } from '@/app/(auth)/actions';
import { ThemeToggle } from '../theme-toggle';

export function UserMenu({ name, email, accountHref }: { name: string; email: string; accountHref?: string }) {
  return (
    <div className="flex items-center gap-1">
      <ThemeToggle />
      {accountHref ? <>
        <a href={accountHref} title="Minha conta" className="hidden rounded-lg px-2 py-1 text-right text-sm leading-tight hover:bg-stone-100 sm:block dark:hover:bg-stone-800">
          <p className="font-medium">{name}</p>
          <p className="text-xs text-stone-500">{email}</p>
        </a>
        <a href={accountHref} aria-label="Minha conta" className="inline-flex size-9 items-center justify-center rounded-lg text-stone-600 hover:bg-stone-100 sm:hidden dark:text-stone-300 dark:hover:bg-stone-800"><UserRound className="size-4" aria-hidden /></a>
      </> : (
        <div className="hidden text-right text-sm leading-tight sm:block">
          <p className="font-medium">{name}</p>
          <p className="text-xs text-stone-500">{email}</p>
        </div>
      )}
      <form action={logoutAction}>
        <button className="inline-flex size-9 items-center justify-center rounded-lg text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800" aria-label="Sair"><LogOut className="size-4" aria-hidden /></button>
      </form>
    </div>
  );
}
