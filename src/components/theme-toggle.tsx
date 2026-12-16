'use client';
import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';

export function ThemeToggle() {
  const [darkMode, setDarkMode] = useState(false);
  useEffect(() => { setDarkMode(document.documentElement.classList.contains('dark')); }, []);
  function toggle() {
    const dark = document.documentElement.classList.toggle('dark');
    setDarkMode(dark);
    localStorage.setItem('tema', dark ? 'escuro' : 'claro');
  }
  return (
    <button type="button" onClick={toggle} role="switch" aria-checked={darkMode} className="premium-theme-switch relative inline-flex h-9 w-16 shrink-0 items-center rounded-full border border-stone-300 bg-stone-100 p-1 dark:border-stone-600 dark:bg-stone-800" aria-label="Alternar modo claro ou escuro">
      <span className="absolute inset-y-1 left-1 flex w-7 items-center justify-center rounded-full bg-white text-stone-700 shadow-sm transition-transform duration-300 dark:translate-x-6 dark:bg-stone-600 dark:text-white"><Sun className="size-4 dark:hidden" aria-hidden /><Moon className="hidden size-4 dark:block" aria-hidden /></span>
    </button>
  );
}
