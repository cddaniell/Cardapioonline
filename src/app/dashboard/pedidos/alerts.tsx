'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BellRing, Volume2, VolumeX } from 'lucide-react';
import { STALE_MINUTES } from '@/lib/order-status';

const POLL_MS = 15_000;
/** Enquanto houver pedido esperando aceite, o som se repete (como nos apps de entrega). */
const REPEAT_MS = 30_000;
const SOUND_KEY = 'som-pedidos';

type Pulse = { novos: number; parados: number; ultimo: number; chegadas: number };

/** Toca um "plim-plim" curto gerado no navegador (sem arquivo de áudio). */
function ding(ctx: AudioContext) {
  const t0 = ctx.currentTime;
  [0, 0.45].forEach(offset => [880, 1320].forEach((f, i) => {
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = f;
    const s = t0 + offset + i * 0.16;
    g.gain.setValueAtTime(0.0001, s); g.gain.exponentialRampToValueAtTime(0.5, s + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, s + 0.3);
    o.connect(g).connect(ctx.destination); o.start(s); o.stop(s + 0.32);
  }));
}

/**
 * Aviso de pedido novo em qualquer tela do painel: consulta a cada 15 s, toca o som,
 * mostra uma faixa e põe a quantidade no título da aba. Pedido parado (sem confirmar há
 * mais de 10 min) fica em destaque e o som se repete a cada minuto.
 */
export function OrderAlerts() {
  const router = useRouter();
  const path = usePathname();
  const pathRef = useRef(path);
  pathRef.current = path;
  const audio = useRef<AudioContext | null>(null);
  const last = useRef<number | null>(null);
  const lastStaleDing = useRef(0);
  const [pulse, setPulse] = useState<Pulse | null>(null);
  const [fresh, setFresh] = useState<number | null>(null);
  const [sound, setSound] = useState<'ligado' | 'desligado' | 'bloqueado'>('desligado');
  const [rings, setRings] = useState(0);

  const ring = useCallback(() => {
    setRings(n => n + 1);
    const ctx = audio.current;
    if (!ctx) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    if (ctx.state === 'running') ding(ctx); else setSound('bloqueado');
  }, []);

  const enableSound = useCallback(() => {
    try {
      audio.current ??= new AudioContext();
      audio.current.resume().then(() => { setSound('ligado'); ding(audio.current!); }).catch(() => setSound('bloqueado'));
      localStorage.setItem(SOUND_KEY, '1');
    } catch { setSound('bloqueado'); }
  }, []);

  const disableSound = () => { localStorage.setItem(SOUND_KEY, '0'); setSound('desligado'); audio.current?.suspend().catch(() => {}); };

  // Som escolhido antes: o navegador só libera o áudio depois de um toque na página.
  useEffect(() => {
    if (localStorage.getItem(SOUND_KEY) !== '1') return;
    try { audio.current = new AudioContext(); } catch { return; }
    setSound(audio.current.state === 'running' ? 'ligado' : 'bloqueado');
    const unlock = () => audio.current?.resume().then(() => setSound('ligado')).catch(() => {});
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => { window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock); };
  }, []);

  useEffect(() => {
    let stop = false;
    async function check() {
      try {
        const r = await fetch('/dashboard/pedidos/pulso', { cache: 'no-store' });
        if (!r.ok || stop) return;
        const p = (await r.json()) as Pulse;
        setPulse(p);
        if (p.novos === 0) setFresh(null); // já confirmaram: a faixa some sozinha
        if (last.current !== null && p.chegadas > last.current) {
          setFresh(p.ultimo);
          ring();
          if (pathRef.current.startsWith('/dashboard/pedidos') || pathRef.current === '/dashboard') router.refresh();
          lastStaleDing.current = Date.now();
        } else if (p.novos > 0 && Date.now() - lastStaleDing.current >= REPEAT_MS) {
          if (last.current !== null) ring();
          lastStaleDing.current = Date.now();
        } else if (pathRef.current === '/dashboard/pedidos') router.refresh(); // atualiza o tempo de espera
        last.current = p.chegadas;
      } catch { /* sem conexão: tenta de novo no próximo ciclo */ }
    }
    check();
    // Consulta também com a aba em segundo plano ou a tela apagada: o pedido não pode chegar em silêncio.
    const t = setInterval(check, POLL_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { stop = true; clearInterval(t); document.removeEventListener('visibilitychange', onVisible); };
  }, [ring, router]);

  // Com o som ligado, mantém a tela acesa (tablet ou celular no balcão) enquanto o painel está aberto.
  useEffect(() => {
    if (sound !== 'ligado' || !('wakeLock' in navigator)) return;
    let lock: { release(): Promise<void> } | null = null;
    const take = () => { if (document.visibilityState === 'visible') navigator.wakeLock.request('screen').then(l => { lock = l; }).catch(() => {}); };
    take();
    document.addEventListener('visibilitychange', take);
    return () => { document.removeEventListener('visibilitychange', take); lock?.release().catch(() => {}); };
  }, [sound]);

  // Quantidade de pedidos novos no título da aba. A navegação troca o título, então ele é reaplicado.
  const novos = pulse?.novos ?? 0;
  useEffect(() => {
    const apply = () => {
      const base = document.title.replace(/^\(\d+\) /, '');
      const want = novos ? `(${novos}) ${base}` : base;
      if (document.title !== want) document.title = want;
    };
    apply();
    const obs = new MutationObserver(apply);
    obs.observe(document.head, { subtree: true, childList: true, characterData: true });
    return () => obs.disconnect();
  }, [novos, path]);

  return (
    <div data-testid="avisos-pedidos" data-toques={rings} className="space-y-0">
      {fresh !== null && (
        <div role="alert" key={fresh} className="pedido-novo-entra flex flex-wrap items-center gap-3 bg-emerald-600 px-4 py-3 text-white sm:px-6">
          <BellRing className="sino-balanca size-6 shrink-0" aria-hidden />
          <p className="flex-1 text-lg font-semibold">Pedido novo! #{fresh}</p>
          <Link href="/dashboard/pedidos" onClick={() => setFresh(null)} className="rounded-lg bg-white px-4 py-2 font-semibold text-emerald-800">Ver pedidos</Link>
          <button onClick={() => setFresh(null)} className="px-2 py-2 text-sm underline">Fechar</button>
        </div>
      )}
      {pulse && pulse.parados > 0 && (
        <div role="alert" data-testid="pedido-parado" className="flex flex-wrap items-center gap-3 bg-amber-400 px-4 py-3 text-stone-950 sm:px-6">
          <p className="flex-1 font-semibold">
            {pulse.parados === 1 ? '1 pedido está esperando' : `${pulse.parados} pedidos estão esperando`} confirmação há mais de {STALE_MINUTES} minutos.
          </p>
          <Link href="/dashboard/pedidos" className="rounded-lg bg-stone-950 px-4 py-2 font-semibold text-white">Ver agora</Link>
        </div>
      )}
      {sound !== 'ligado' && (sound === 'bloqueado' || path === '/dashboard' || path.startsWith('/dashboard/pedidos')) && (
        <div className="flex flex-wrap items-center gap-3 border-b border-stone-200 bg-stone-50 px-4 py-2 text-sm sm:px-6 dark:border-stone-800 dark:bg-stone-900">
          <VolumeX className="size-5 shrink-0 text-stone-500" aria-hidden />
          <p className="flex-1">{sound === 'bloqueado' ? 'O navegador bloqueou o som. Toque no botão para liberar.' : 'Ligue o som: ele toca a cada 30 segundos até alguém aceitar o pedido.'}</p>
          <button onClick={enableSound} className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand-600 px-4 font-semibold text-white"><Volume2 className="size-4" aria-hidden />Ligar som</button>
        </div>
      )}
      {sound === 'ligado' && path === '/dashboard/pedidos' && (
        <div className="flex justify-end px-4 pt-2 text-sm sm:px-6">
          <button onClick={disableSound} className="inline-flex items-center gap-1 text-stone-600 underline dark:text-stone-400"><Volume2 className="size-4" aria-hidden />Som ligado (desligar)</button>
        </div>
      )}
    </div>
  );
}
