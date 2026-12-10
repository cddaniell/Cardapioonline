'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/** Atualiza a página sozinha a cada 30 segundos enquanto o pedido não termina. */
export function AutoRefresh({ active }: { active: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => { if (document.visibilityState === 'visible') router.refresh(); }, 30_000);
    return () => clearInterval(t);
  }, [active, router]);
  return null;
}
