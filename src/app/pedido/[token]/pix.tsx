'use client';
import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Copy, Check } from 'lucide-react';
import { checkPixAction } from './actions';

/** Pix para pagar agora: QR code, copia e cola, prazo e "Já paguei". A página confere sozinha a cada 5 segundos. */
export function PixBox({ token, image, payload, expiresAt, amount }: { token: string; image: string | null; payload: string | null; expiresAt: string; amount: string }) {
  const router = useRouter();
  const [copied, setCopied] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [left, setLeft] = useState<number | null>(null);

  useEffect(() => {
    const end = new Date(expiresAt).getTime();
    const tick = () => setLeft(Math.max(0, Math.floor((end - Date.now()) / 1000)));
    tick();
    const t = setInterval(tick, 1000);
    const r = setInterval(() => { if (document.visibilityState === 'visible') router.refresh(); }, 5000);
    return () => { clearInterval(t); clearInterval(r); };
  }, [expiresAt, router]);

  async function copy() {
    if (!payload) return;
    try { await navigator.clipboard.writeText(payload); setCopied(true); setTimeout(() => setCopied(false), 3000); }
    catch { setMsg('Não deu para copiar. Toque e segure no código abaixo para copiar.'); }
  }

  function check() {
    setMsg(null);
    start(async () => {
      const r = await checkPixAction(token);
      if (!r.ok) { setMsg(r.error ?? 'Tente de novo.'); return; }
      if (r.status === 'pago') { router.refresh(); return; }
      setMsg(r.status === 'pendente' ? 'Ainda não chegou. Às vezes o banco leva alguns segundos; esta página avisa sozinha.' : null);
      router.refresh();
    });
  }

  const mm = left === null ? '' : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  return (
    <section aria-labelledby="h-pix" className="rounded-2xl bg-white p-5 text-center ring-1 ring-stone-200 dark:bg-graphite dark:ring-stone-800" data-testid="pix-pagar">
      <h2 id="h-pix" className="text-xl font-bold">Pague {amount} com Pix</h2>
      <p className="mt-1 text-stone-700 dark:text-stone-300">Abra o app do seu banco, escolha <strong>Pix copia e cola</strong> e cole o código. Ou leia o QR code.</p>
      {payload && (
        <button type="button" onClick={copy} className="mt-4 flex h-16 w-full items-center justify-center gap-2 rounded-2xl bg-emerald-700 text-lg font-bold text-white">
          {copied ? <><Check className="size-6" aria-hidden />Código copiado!</> : <><Copy className="size-6" aria-hidden />Copiar código Pix</>}
        </button>
      )}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {image && <img src={`data:image/png;base64,${image}`} alt="QR code do Pix" className="mx-auto mt-4 size-56" />}
      {payload && <p className="mt-2 break-all rounded-xl bg-stone-100 p-3 font-mono text-xs text-stone-700 select-all dark:bg-stone-800 dark:text-stone-300" data-testid="pix-copia-cola">{payload}</p>}
      <p className="mt-3 font-medium" aria-live="polite">{left === 0 ? 'O prazo acabou. Atualizando…' : <>Pague em até <span data-testid="pix-prazo">{mm}</span></>}</p>
      <button type="button" onClick={check} disabled={pending} className="mt-3 h-14 w-full rounded-2xl font-semibold ring-1 ring-stone-300 disabled:opacity-60 dark:ring-stone-700">{pending ? 'Conferindo…' : 'Já paguei'}</button>
      {msg && <p role="status" className="mt-2 text-stone-700 dark:text-stone-300">{msg}</p>}
      <p className="mt-3 text-sm text-stone-600 dark:text-stone-400">O pedido só vai para a loja depois que o Pix for pago. Se não pagar em 30 minutos, ele é cancelado sozinho e nada é cobrado.</p>
    </section>
  );
}
