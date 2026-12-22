'use client';
import { useEffect } from 'react';

/**
 * Páginas do cliente final ficam sempre no tema claro (as cores são as da loja). O script do layout
 * já resolve na primeira carga; isto cobre a navegação dentro do site (sem recarregar) e devolve o
 * tema escolhido ao sair.
 */
export function LightPage() {
  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('dark');
    return () => {
      let saved: string | null = null;
      try { saved = localStorage.getItem('tema'); } catch { /* sem acesso */ }
      if (!/^\/(loja|pedido)\//.test(location.pathname)) root.classList.toggle('dark', saved !== 'claro');
    };
  }, []);
  return null;
}
