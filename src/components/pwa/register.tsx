'use client';
import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

/** Registra o service worker (só no site publicado) e mostra uma faixa quando a internet cai. */
export function PwaRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
  }, []);
  return null;
}

export function OfflineBar() {
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const sync = () => setOffline(!navigator.onLine);
    sync();
    addEventListener('online', sync); addEventListener('offline', sync);
    return () => { removeEventListener('online', sync); removeEventListener('offline', sync); };
  }, []);
  if (!offline) return null;
  return (
    <div role="status" data-testid="faixa-offline" className="flex items-center justify-center gap-2 bg-stone-900 px-4 py-2 text-sm font-medium text-white">
      <WifiOff className="size-4" aria-hidden />Sem internet. O PDV continua registrando vendas neste aparelho; o resto volta quando a conexão voltar.
    </div>
  );
}
