'use client';
import { useCallback, useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import type { PublicStore } from '@/server/storefront/service';
import { ItemPicker, linesTotal, toSelections, type PickedLine } from '@/components/pos/item-picker';
import { formatCents, parseMoney } from '@/lib/money';
import { counterSaleAction } from './actions';
import { enqueue, flushQueue, readQueue, writeQueue, type QueuedSale } from '@/lib/offline-queue';
import { isOffline, RECONNECTED_EVENT, reportNetworkFailure } from '@/lib/connection';

const input = 'mt-1 block h-12 w-full rounded-xl border-0 px-3 ring-1 ring-stone-300 dark:bg-stone-900 dark:ring-stone-700';
const radio = 'flex h-12 cursor-pointer items-center justify-center rounded-xl font-medium ring-1 ring-stone-300 has-[:checked]:bg-stone-900 has-[:checked]:text-white dark:ring-stone-700 dark:has-[:checked]:bg-white dark:has-[:checked]:text-stone-900';

/** Caixa do balcão: escolhe os itens, a forma de pagamento e registra. Venda de balcão não paga taxa. */
export function PdvScreen({ store, storeId }: { store: PublicStore; storeId: string }) {
  const router = useRouter();
  const [lines, setLines] = useState<PickedLine[]>([]);
  const [key, setKey] = useState('');
  const [f, setF] = useState({ customerName: '', phone: '', payment: 'dinheiro' as 'dinheiro' | 'cartao' | 'pix', received: '', notes: '', kitchen: false });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  useEffect(() => setKey(crypto.randomUUID()), []);
  // Fila de vendas feitas sem internet (fica no aparelho e é enviada quando a conexão volta).
  const [queue, setQueue] = useState<QueuedSale[]>([]);
  const [syncing, setSyncing] = useState(false);
  const flush = useCallback(async () => {
    if (!navigator.onLine || isOffline() || !readQueue(storeId).some(q => !q.error)) { setQueue(readQueue(storeId)); return; }
    setSyncing(true);
    const r = await flushQueue(storeId, async p => {
      const x = await counterSaleAction(p);
      return x.ok ? { ok: true } : { ok: false, error: x.error };
    });
    setSyncing(false);
    setQueue(r.left);
    if (r.sent) { setMsg({ ok: true, text: `${r.sent === 1 ? '1 venda salva no aparelho foi enviada' : `${r.sent} vendas salvas no aparelho foram enviadas`}.` }); router.refresh(); }
  }, [storeId, router]);
  useEffect(() => {
    flush();
    const t = setInterval(flush, 20_000);
    addEventListener('online', flush);
    addEventListener(RECONNECTED_EVENT, flush);
    return () => { clearInterval(t); removeEventListener('online', flush); removeEventListener(RECONNECTED_EVENT, flush); };
  }, [flush]);
  const total = linesTotal(store, lines);
  const received = parseMoney(f.received);
  const change = f.payment === 'dinheiro' && received && received >= total ? received - total : null;

  function clearSale() {
    setLines([]); setKey(crypto.randomUUID()); setF(x => ({ ...x, customerName: '', phone: '', received: '', notes: '' }));
  }
  function submit() {
    setMsg(null);
    const payload = {
      idempotencyKey: key, expectedTotalCents: total, items: toSelections(lines), customerName: f.customerName, phone: f.phone,
      payment: f.payment, changeFor: f.payment === 'dinheiro' ? f.received : '', notes: f.notes, sendToKitchen: f.kitchen,
    };
    const saveOffline = () => {
      enqueue(storeId, { key, payload, createdAt: new Date().toISOString() });
      setQueue(readQueue(storeId));
      setMsg({ ok: true, text: `Sem internet: venda de ${formatCents(total)} salva neste aparelho${change ? ` · troco ${formatCents(change)}` : ''}. Será enviada sozinha quando a internet voltar.` });
      clearSale();
    };
    if (!navigator.onLine || isOffline()) { saveOffline(); return; }
    start(async () => {
      let r;
      try { r = await counterSaleAction(payload); } catch { saveOffline(); reportNetworkFailure(); return; }
      if (r.ok) {
        setMsg({ ok: true, text: `Venda #${r.number} registrada: ${formatCents(r.totalCents)}${change ? ` · troco ${formatCents(change)}` : ''}.` });
        clearSale();
        router.refresh();
      } else {
        setMsg({ ok: false, text: r.error });
        if (r.refresh) router.refresh();
      }
    });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <ItemPicker store={store} lines={lines} setLines={setLines} />
      <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
        <div className="space-y-3 rounded-xl bg-white p-4 ring-1 ring-stone-200 dark:bg-stone-900 dark:ring-stone-800">
          <h2 className="text-lg font-semibold">Pagamento</h2>
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Forma de pagamento">
            {(['dinheiro', 'cartao', 'pix'] as const).map(p => (
              <label key={p} className={radio}><input type="radio" name="pag" className="sr-only" checked={f.payment === p} onChange={() => setF({ ...f, payment: p })} />{p === 'dinheiro' ? 'Dinheiro' : p === 'cartao' ? 'Cartão' : 'Pix'}</label>
            ))}
          </div>
          {f.payment === 'dinheiro' && (
            <label className="block text-sm font-medium">Valor recebido (opcional)
              <input className={input} value={f.received} onChange={e => setF({ ...f, received: e.target.value })} inputMode="decimal" placeholder="Ex.: 50,00" />
              {change !== null && <span className="mt-1 block text-base font-semibold text-emerald-700" data-testid="troco">Troco: {formatCents(change)}</span>}
            </label>
          )}
          <label className="block text-sm font-medium">Nome do cliente (opcional)<input className={input} value={f.customerName} onChange={e => setF({ ...f, customerName: e.target.value })} maxLength={80} /></label>
          <label className="block text-sm font-medium">Telefone (opcional)<input className={input} value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} inputMode="tel" /></label>
          <label className="block text-sm font-medium">Observação (opcional)<input className={input} value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} maxLength={280} /></label>
          <label className="flex min-h-12 items-center gap-3 text-sm"><input type="checkbox" checked={f.kitchen} onChange={e => setF({ ...f, kitchen: e.target.checked })} className="size-5 accent-brand-600" />Mandar para o preparo (aparece em Pedidos até ficar pronto)</label>
          <p className="flex justify-between text-xl font-bold"><span>Total</span><span>{formatCents(total)}</span></p>
          {queue.length > 0 && (
            <div className="space-y-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200" data-testid="fila-offline">
              <p className="font-semibold">{syncing ? 'Enviando vendas salvas…' : `${queue.filter(q => !q.error).length} venda(s) salva(s) neste aparelho esperando internet.`}</p>
              {queue.filter(q => q.error).map(q => (
                <p key={q.key} className="flex items-center justify-between gap-2" data-testid="venda-recusada">
                  <span>Venda de {formatCents(q.payload.expectedTotalCents)} ({new Date(q.createdAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}) não foi aceita: {q.error} Refaça a venda e descarte esta.</span>
                  <button type="button" className="shrink-0 font-semibold underline" onClick={() => { writeQueue(storeId, readQueue(storeId).filter(x => x.key !== q.key)); setQueue(readQueue(storeId)); }}>Descartar</button>
                </p>
              ))}
            </div>
          )}
          {msg && <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'rounded-lg bg-emerald-50 px-3 py-2 font-medium text-emerald-800' : 'rounded-lg bg-red-50 px-3 py-2 font-medium text-red-800'}>{msg.text}</p>}
          <button type="button" onClick={submit} disabled={pending || !key || lines.length === 0}
            className="flex h-14 w-full items-center justify-center rounded-xl bg-brand-600 text-lg font-semibold text-white disabled:opacity-50">
            {pending ? 'Registrando…' : `Registrar venda · ${formatCents(total)}`}
          </button>
        </div>
      </aside>
    </div>
  );
}
