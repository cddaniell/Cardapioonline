'use client';
import { Moon, Sun } from 'lucide-react';

export function ThemeToggle() {
  function toggle() {
    const dark = document.documentElement.classList.toggle('dark');
    localStorage.setItem('tema', dark ? 'escuro' : 'claro');
  }
  return (
    <button type="button" onClick={toggle} className="inline-flex size-9 items-center justify-center rounded-lg text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800" aria-label="Alternar modo claro ou escuro">
      <Sun className="hidden size-4 dark:block" aria-hidden /><Moon className="size-4 dark:hidden" aria-hidden />
    </button>
  );
}
