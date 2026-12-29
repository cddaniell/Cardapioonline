'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/** Atualiza a página sozinha a cada 10 segundos enquanto o pedido não termina. */
export function AutoRefresh({ active }: { active: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const refresh = () => { if (document.visibilityState === 'visible') router.refresh(); };
    const t = setInterval(refresh, 10_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [active, router]);
  return null;
}
