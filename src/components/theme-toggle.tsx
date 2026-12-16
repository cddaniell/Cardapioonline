'use client';
import { useEffect, useState } from 'react';
import { Moon, Sun, Palette } from 'lucide-react';

const ACCENTS = [{ id: 'laranja', label: 'Laranja neon', color: '#ff6a00' }, { id: 'azul', label: 'Azul elétrico', color: '#548aff' }, { id: 'ciano', label: 'Ciano neon', color: '#00cfff' }, { id: 'roxo', label: 'Roxo futurista', color: '#9560ff' }, { id: 'verde', label: 'Verde neon', color: '#39ff88' }, { id: 'rosa', label: 'Rosa magenta', color: '#ff3d81' }];
export function ThemeToggle() {
  const [darkMode, setDarkMode] = useState(false);
  const [accent, setAccent] = useState('laranja');
  const [paletteOpen, setPaletteOpen] = useState(false);
  useEffect(() => { const value = document.documentElement.dataset.accent; if (ACCENTS.some(a => a.id === value)) setAccent(value!); }, []);
  function chooseAccent(value: string) { document.documentElement.dataset.accent = value; setAccent(value); try { localStorage.setItem('cor-destaque', value); } catch {} setPaletteOpen(false); }
  useEffect(() => { setDarkMode(document.documentElement.classList.contains('dark')); }, []);
  function toggle() {
    const dark = document.documentElement.classList.toggle('dark');
    setDarkMode(dark);
    localStorage.setItem('tema', dark ? 'escuro' : 'claro');
  }
  return (
    <div className="relative flex items-center gap-1">
    <button type="button" onClick={toggle} role="switch" aria-checked={darkMode} className="premium-theme-switch relative inline-flex h-9 w-16 shrink-0 items-center rounded-full border border-stone-300 bg-stone-100 p-1 dark:border-stone-600 dark:bg-stone-800" aria-label="Alternar modo claro ou escuro">
      <span className="absolute inset-y-1 left-1 flex w-7 items-center justify-center rounded-full bg-white text-stone-700 shadow-sm transition-transform duration-300 dark:translate-x-6 dark:bg-stone-600 dark:text-white"><Sun className="size-4 dark:hidden" aria-hidden /><Moon className="hidden size-4 dark:block" aria-hidden /></span>
    </button>
    <button type="button" aria-label="Configurar cores" aria-expanded={paletteOpen} onClick={() => setPaletteOpen(v => !v)} className="grid size-10 place-items-center rounded-xl text-brand-700 dark:text-brand-100"><Palette className="size-5" aria-hidden /></button>
    {paletteOpen && <div className="absolute right-0 top-full z-50 mt-2 w-56 rounded-2xl border border-stone-200 bg-white p-3 shadow-xl dark:border-stone-700 dark:bg-stone-900" onKeyDown={e => { if (e.key === 'Escape') setPaletteOpen(false); }}><p className="mb-2 text-sm font-semibold">Cor de destaque</p>{ACCENTS.map(a => <button key={a.id} type="button" aria-pressed={accent === a.id} onClick={() => chooseAccent(a.id)} className="flex min-h-11 w-full items-center gap-3 rounded-lg px-2 text-left text-sm hover:bg-stone-100 dark:hover:bg-stone-800"><span aria-hidden className="size-5 rounded-full ring-1 ring-stone-400" style={{ backgroundColor: a.color }} />{a.label}{accent === a.id && <span className="ml-auto" aria-hidden>✓</span>}</button>)}</div>}
    </div>
  );
}
