'use client';
import { useEffect } from 'react';

/** Registra o service worker (só no site publicado). O aviso de sem internet é o ConnectionIndicator (layout raiz). */
export function PwaRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
  }, []);
  return null;
}
