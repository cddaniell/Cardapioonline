'use client';
import { useEffect, useState, useTransition } from 'react';
import { Bell, BellOff } from 'lucide-react';
import { removePushAction, savePushAction, testPushAction } from '@/app/dashboard/avisos/actions';

type State = 'carregando' | 'sem-suporte' | 'iphone-instalar' | 'bloqueado' | 'desligado' | 'ligado';

const keyBytes = (b64: string) => {
  const s = atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(s, c => c.charCodeAt(0));
};

/**
 * Avisos no celular: pedido novo e cliente pedindo atendente. No iPhone só funciona com o painel instalado na
 * tela de início (Safari → Compartilhar → Adicionar à Tela de Início), a partir do iOS 16.4.
 */
export function PushToggle({ publicKey }: { publicKey: string }) {
  const [state, setState] = useState<State>('carregando');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    (async () => {
      const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
      const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
        setState(ios && !standalone ? 'iphone-instalar' : 'sem-suporte'); return;
      }
      if (Notification.permission === 'denied') { setState('bloqueado'); return; }
      const reg = await navigator.serviceWorker.getRegistration('/');
      const sub = await reg?.pushManager.getSubscription();
      setState(sub ? 'ligado' : 'desligado');
    })().catch(() => setState('sem-suporte'));
  }, []);

  const enable = () => start(async () => {
    setMsg(null);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') { setState(perm === 'denied' ? 'bloqueado' : 'desligado'); return; }
      const reg = (await navigator.serviceWorker.getRegistration('/')) ?? (await navigator.serviceWorker.register('/sw.js', { scope: '/' }));
      await navigator.serviceWorker.ready;
      const old = await reg.pushManager.getSubscription();
      const sub = old ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
      const r = await savePushAction(JSON.stringify(sub.toJSON()));
      if (!r.ok) { await sub.unsubscribe().catch(() => {}); setMsg({ ok: false, text: r.error }); return; }
      setState('ligado');
      setMsg({ ok: true, text: 'Pronto! Este aparelho vai avisar a cada pedido novo e quando um cliente pedir atendente.' });
    } catch {
      setMsg({ ok: false, text: 'Não foi possível ligar os avisos neste aparelho.' });
    }
  });

  const disable = () => start(async () => {
    setMsg(null);
    const reg = await navigator.serviceWorker.getRegistration('/');
    const sub = await reg?.pushManager.getSubscription();
    if (sub) { await removePushAction(sub.endpoint); await sub.unsubscribe().catch(() => {}); }
    setState('desligado');
  });

  const test = () => start(async () => {
    const r = await testPushAction();
    setMsg(r.ok ? { ok: true, text: r.message ?? 'Enviado.' } : { ok: false, text: r.error });
  });

  return (
    <div className="space-y-2 rounded-xl bg-violet-50 p-3 text-sm ring-1 ring-violet-200 dark:bg-violet-950/30 dark:ring-violet-900" data-testid="avisos-celular">
      <div className="flex items-center gap-2 font-semibold">
        {state === 'ligado' ? <Bell className="size-4 text-violet-700 dark:text-violet-300" aria-hidden /> : <BellOff className="size-4 text-stone-500" aria-hidden />}
        Avisos no celular {state === 'ligado' && <span className="font-normal text-emerald-700 dark:text-emerald-300">· ligados neste aparelho</span>}
      </div>
      {state === 'carregando' && <p className="text-stone-600 dark:text-stone-400">Verificando…</p>}
      {state === 'desligado' && <>
        <p className="text-stone-700 dark:text-stone-300">Receba um aviso no celular a cada pedido novo, mesmo com o painel fechado, e quando um cliente pedir atendente no WhatsApp.</p>
        <button type="button" onClick={enable} disabled={pending} className="min-h-11 rounded-lg bg-violet-700 px-4 font-medium text-white hover:bg-violet-800 disabled:opacity-60">{pending ? 'Ligando…' : 'Ligar avisos neste aparelho'}</button>
      </>}
      {state === 'ligado' && <div className="flex flex-wrap gap-2">
        <button type="button" onClick={test} disabled={pending} className="min-h-11 rounded-lg bg-white px-4 font-medium ring-1 ring-violet-300 hover:bg-violet-100 disabled:opacity-60 dark:bg-stone-900 dark:ring-violet-800">Mandar aviso de teste</button>
        <button type="button" onClick={disable} disabled={pending} className="min-h-11 rounded-lg px-4 text-stone-700 underline dark:text-stone-300">Desligar</button>
      </div>}
      {state === 'iphone-instalar' && <p className="text-stone-700 dark:text-stone-300">No iPhone, instale o painel primeiro: no <b>Safari</b>, toque em <b>Compartilhar</b> → <b>Adicionar à Tela de Início</b>. Depois abra pelo ícone da NextMenu e ligue os avisos aqui.</p>}
      {state === 'bloqueado' && <p className="text-stone-700 dark:text-stone-300">Os avisos estão bloqueados neste navegador. Libere em <b>Configurações do navegador → Notificações</b> e volte aqui.</p>}
      {state === 'sem-suporte' && <p className="text-stone-700 dark:text-stone-300">Este navegador não mostra avisos. No Android use o Chrome; no iPhone, instale o painel na tela de início pelo Safari.</p>}
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'text-emerald-800 dark:text-emerald-300' : 'text-red-800 dark:text-red-300'}>{msg.text}</p>}
    </div>
  );
}
