'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/** Atualiza a tela sozinha (mensagens novas) enquanto ela está aberta e visível. Não mexe no que está sendo digitado. */
export function LiveRefresh({ seconds = 8 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const tick = () => { if (document.visibilityState === 'visible') router.refresh(); };
    const t = setInterval(tick, seconds * 1000);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', tick); };
  }, [router, seconds]);
  return null;
}

/** Leva a conversa até a última mensagem quando abre e quando chega mensagem nova. */
export function ScrollToEnd({ marker }: { marker: string }) {
  useEffect(() => {
    // Espera o roteador terminar de rolar a página para o topo e então desce até a última mensagem.
    const t = setTimeout(() => window.scrollTo({ top: document.documentElement.scrollHeight }), 150);
    return () => clearTimeout(t);
  }, [marker]);
  return <span id="fim-da-conversa" aria-hidden />;
}
