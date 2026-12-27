'use client';
import { useSyncExternalStore } from 'react';

/**
 * Estado da conexão com o servidor, igual para todas as telas.
 *
 * O navegador só diz "sem internet" quando o Wi-Fi cai. Na loja é comum o Wi-Fi (a rede local)
 * continuar ligado e a internet da operadora cair: o navegador continua dizendo "online".
 * Por isso, além dos avisos do navegador, a página pergunta ao servidor a cada 20 s
 * (/api/ping, sem banco) se ele responde. Duas falhas seguidas = sem conexão.
 * Quando volta, todas as telas recebem o evento "conexao-voltou" para enviar o que ficou guardado.
 */
export type ConnState = 'online' | 'offline';
export const RECONNECTED_EVENT = 'conexao-voltou';

const INTERVAL_MS = 20_000;
const OFFLINE_INTERVAL_MS = 5_000;
const TIMEOUT_MS = 6_000;

let state: ConnState = 'online';
let fails = 0;
let started = false;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function set(next: ConnState) {
  if (next === state) return;
  state = next;
  listeners.forEach(l => l());
  if (next === 'online') window.dispatchEvent(new Event(RECONNECTED_EVENT));
}

async function probe() {
  if (!navigator.onLine) { fails = 2; set('offline'); return; }
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const r = await fetch('/api/ping', { cache: 'no-store', signal: ctl.signal });
    if (!r.ok) throw new Error(String(r.status));
    fails = 0; set('online');
  } catch {
    fails += 1;
    if (fails >= 2) set('offline');
  } finally { clearTimeout(t); }
}

function schedule(ms = state === 'offline' ? OFFLINE_INTERVAL_MS : INTERVAL_MS) {
  clearTimeout(timer);
  timer = setTimeout(async () => {
    if (document.visibilityState === 'visible') await probe();
    schedule();
  }, ms);
}

function start() {
  if (started || typeof window === 'undefined') return;
  started = true;
  addEventListener('offline', () => { fails = 2; set('offline'); schedule(); });
  addEventListener('online', () => { probe().then(() => schedule()); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') probe().then(() => schedule()); });
  if (!navigator.onLine) { fails = 2; state = 'offline'; }
  schedule(state === 'offline' ? 0 : INTERVAL_MS);
}

/** Uma tela que tentou falar com o servidor e falhou avisa aqui (confere na hora). */
export function reportNetworkFailure() {
  start();
  probe().then(() => schedule());
}

export function isOffline() { return state === 'offline'; }

function subscribe(l: () => void) { start(); listeners.add(l); return () => { listeners.delete(l); }; }

export function useConnection(): ConnState {
  return useSyncExternalStore(subscribe, () => state, () => 'online');
}
