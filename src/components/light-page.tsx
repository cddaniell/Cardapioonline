'use client';
import { Moon, Sun } from 'lucide-react';
import { useEffect } from 'react';

/** Preferência do cliente final, separada do tema do painel. Padrão: escuro (preto com a cor da loja). */
export const CLIENT_THEME_KEY = 'tema-cliente';
const CLIENT_PATH = /^\/(loja|pedido)\//;

function clientDark() {
  try { return localStorage.getItem(CLIENT_THEME_KEY) !== 'claro'; } catch { return true; }
}

/**
 * Páginas do cliente final abrem no tema escuro, a menos que o cliente escolha o claro. O script do
 * layout já resolve na primeira carga; isto cobre a navegação sem recarregar e devolve o tema do
 * painel/site ao sair.
 */
export function LightPage() {
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', clientDark());
    return () => {
      let saved: string | null = null;
      try { saved = localStorage.getItem('tema'); } catch { /* sem acesso */ }
      if (!CLIENT_PATH.test(location.pathname)) root.classList.toggle('dark', saved !== 'claro');
    };
  }, []);
  return null;
}

/** Sol/lua no cardápio: troca entre escuro e claro e lembra a escolha neste aparelho. */
export function ClientThemeToggle({ className = '' }: { className?: string }) {
  function toggle() {
    const dark = document.documentElement.classList.toggle('dark');
    try { localStorage.setItem(CLIENT_THEME_KEY, dark ? 'escuro' : 'claro'); } catch { /* sem acesso */ }
  }
  return (
    <button type="button" onClick={toggle} data-testid="tema-cliente" aria-label="Alternar cardápio claro ou escuro"
      className={`grid size-11 place-items-center rounded-full bg-black/45 text-white backdrop-blur transition active:scale-90 ${className}`}>
      <Sun className="hidden size-5 dark:block" aria-hidden /><Moon className="size-5 dark:hidden" aria-hidden />
    </button>
  );
}
