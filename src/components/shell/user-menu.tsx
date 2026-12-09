import { LogOut } from 'lucide-react';
import { logoutAction } from '@/app/(auth)/actions';
import { ThemeToggle } from '../theme-toggle';

export function UserMenu({ name, email }: { name: string; email: string }) {
  return (
    <div className="flex items-center gap-1">
      <ThemeToggle />
      <div className="hidden text-right text-sm leading-tight sm:block">
        <p className="font-medium">{name}</p>
        <p className="text-xs text-stone-500">{email}</p>
      </div>
      <form action={logoutAction}>
        <button className="inline-flex size-9 items-center justify-center rounded-lg text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800" aria-label="Sair"><LogOut className="size-4" aria-hidden /></button>
      </form>
    </div>
  );
}
