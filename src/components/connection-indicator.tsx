'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { RECONNECTED_EVENT, useConnection } from '@/lib/connection';

/**
 * Aviso no canto da tela quando a conexão com o servidor cai (Wi-Fi ou internet da operadora).
 * - Sem conexão: sinal de Wi-Fi "procurando" (as ondas acendem uma a uma) e o texto do que acontece.
 * - Voltou: aviso verde por 4 s e a tela se atualiza sozinha, sem perder o que foi digitado.
 * Quem pede menos movimento vê o mesmo aviso parado.
 */
export function ConnectionIndicator({ message = 'O que você digitou fica guardado neste aparelho.' }: { message?: string }) {
  const conn = useConnection();
  const router = useRouter();
  const [back, setBack] = useState(false);
  const wasOffline = useRef(false);

  useEffect(() => {
    if (conn === 'offline') { wasOffline.current = true; setBack(false); }
  }, [conn]);

  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const onBack = () => {
      if (!wasOffline.current) return;
      wasOffline.current = false;
      setBack(true);
      router.refresh();
      t = setTimeout(() => setBack(false), 4000);
    };
    addEventListener(RECONNECTED_EVENT, onBack);
    return () => { removeEventListener(RECONNECTED_EVENT, onBack); clearTimeout(t); };
  }, [router]);

  const offline = conn === 'offline';
  if (!offline && !back) return <div role="status" aria-live="polite" className="sr-only" />;
  return (
    <div role="status" aria-live="polite" data-testid={offline ? 'aviso-sem-internet' : 'aviso-internet-voltou'}
      className="conexao-aviso pointer-events-none fixed bottom-[calc(env(safe-area-inset-bottom)+6.5rem)] left-3 z-[60] lg:bottom-4 lg:left-4">
      <div className={`flex max-w-[19rem] items-center gap-3 rounded-2xl px-4 py-3 text-sm shadow-lg ring-1 ${offline
        ? 'bg-stone-900 text-white ring-white/10'
        : 'bg-emerald-600 text-white ring-emerald-500'}`}>
        {offline ? <WifiSearching /> : <CheckDraw />}
        <div className="min-w-0">
          <p className="font-semibold">{offline ? 'Sem internet' : 'Internet voltou'}</p>
          <p className="text-xs opacity-80">{offline ? message : 'Tudo atualizado. Nada se perdeu.'}</p>
        </div>
      </div>
    </div>
  );
}

function WifiSearching() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="wifi-procurando size-7 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
      <path className="onda onda-3" d="M2 8.8a15 15 0 0 1 20 0" />
      <path className="onda onda-2" d="M5 12.5a10.5 10.5 0 0 1 14 0" />
      <path className="onda onda-1" d="M8.5 16.1a5 5 0 0 1 7 0" />
      <circle className="onda-ponto" cx="12" cy="19.6" r="1.3" fill="currentColor" stroke="none" />
      <path className="wifi-risco" d="M3 3l18 18" stroke="#f59e0b" />
    </svg>
  );
}

function CheckDraw() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-7 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" opacity=".35" />
      <path className="check-desenha" d="M7 12.5l3.2 3.2L17 9" />
    </svg>
  );
}
