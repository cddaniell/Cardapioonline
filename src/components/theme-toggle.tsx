'use client';
import { Moon, Sun } from 'lucide-react';
import { useLayoutEffect, useState } from 'react';
import { ACCENTS } from '@/lib/appearance';

export function ThemeToggle() {
  const [accent, setAccent] = useState('laranja');

  useLayoutEffect(() => {
    const syncAccent = () => setAccent(document.documentElement.dataset.accent ?? 'laranja');
    syncAccent();
    window.addEventListener('cardapio:accent', syncAccent);
    return () => window.removeEventListener('cardapio:accent', syncAccent);
  }, []);

  function toggle() {
    const dark = document.documentElement.classList.toggle('dark');
    try { localStorage.setItem('tema', dark ? 'escuro' : 'claro'); } catch {}
  }

  return (
    <div className="flex shrink-0 items-center gap-1">
      <button type="button" onClick={toggle} className="inline-flex size-11 items-center justify-center rounded-lg text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800" aria-label="Alternar modo claro ou escuro">
        <Sun className="hidden size-4 dark:block" aria-hidden /><Moon className="size-4 dark:hidden" aria-hidden />
      </button>
      <select aria-label="Cor de destaque" value={accent} className="h-11 max-w-24 rounded-lg border border-stone-300 bg-white px-1 text-xs dark:border-stone-700 dark:bg-stone-900" onChange={event => {
        const next = event.target.value;
        document.documentElement.dataset.accent = next;
        window.dispatchEvent(new Event('cardapio:accent'));
        try { localStorage.setItem('acento', next); } catch {}
      }}>
        {ACCENTS.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
      </select>
    </div>
  );
}
