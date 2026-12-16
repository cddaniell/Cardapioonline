'use client';
import { useActionState, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { MessageCircle } from 'lucide-react';
import { FormMessage, SubmitButton } from '@/components/ui/form';
import { ACTION_LABEL, type OrderStatus } from '@/lib/order-status';
import { cancelOrderAction, changeStatusAction, refundPixAction, testOrderAction } from './actions';

/** Botão grande que leva o pedido ao próximo passo. Se outra pessoa já mexeu, recusa e atualiza a tela. */
export function StatusButton({ id, seen, to, size = 'lg', className }: { id: string; seen: OrderStatus; to: OrderStatus; size?: 'md' | 'lg'; className?: string }) {
  const [state, action] = useActionState(changeStatusAction, undefined);
  const router = useRouter();
  useEffect(() => { if (state?.error) { reportOrderError(id, state.error); router.refresh(); } }, [state, router, id]);
  return (
    <form action={action} className={className}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="seen" value={seen} />
      <input type="hidden" name="to" value={to} />
      <SubmitButton size={size} className="w-full" pendingText="Salvando…">{ACTION_LABEL[to] ?? to}</SubmitButton>
    </form>
  );
}

/** Cancelamento: fica escondido atrás de um toque e exige o motivo (o cliente vê o motivo). */
export function CancelForm({ id, seen }: { id: string; seen: OrderStatus }) {
  const [state, action] = useActionState(cancelOrderAction, undefined);
  const router = useRouter();
  useEffect(() => { if (state?.error && !state.fields) { reportOrderError(id, state.error); router.refresh(); } }, [state, router, id]);
  return (
    <details className="rounded-xl ring-1 ring-red-200 dark:ring-red-900">
      <summary className="cursor-pointer list-none px-4 py-3 font-medium text-red-700 dark:text-red-300">Cancelar pedido…</summary>
      <form action={action} className="space-y-3 px-4 pb-4">
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="seen" value={seen} />
        <label htmlFor="motivo" className="block text-sm font-medium">Motivo do cancelamento (o cliente vai ver)</label>
        <input id="motivo" name="reason" required minLength={3} maxLength={200} defaultValue={state?.values?.reason}
          placeholder="Ex.: acabou o ingrediente, cliente desistiu"
          className="h-12 w-full rounded-lg border-0 px-3 ring-1 ring-stone-300 dark:bg-stone-950 dark:ring-stone-700" aria-invalid={!!state?.fields?.reason} />
        {state?.fields?.reason && <p className="text-sm text-red-700">{state.fields.reason}</p>}
        <SubmitButton variant="danger" pendingText="Cancelando…">Confirmar cancelamento</SubmitButton>
      </form>
    </details>
  );
}

/** Link do WhatsApp com a mensagem pronta para o cliente (o envio é feito pela própria pessoa). */
export function NotifyCustomer({ href, label }: { href: string; label: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer"
      className="flex h-12 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 font-semibold text-white hover:bg-emerald-700">
      <MessageCircle className="size-5" aria-hidden />{label}
    </a>
  );
}

/** Cria um pedido de teste (limite de 5 por hora). */
export function TestOrderButton() {
  const [state, action] = useActionState(testOrderAction, undefined);
  return (
    <form action={action} className="space-y-2">
      <SubmitButton variant="secondary" pendingText="Criando…">Fazer pedido de teste</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

/** Pedido cancelado com Pix pago cuja devolução automática não foi concluída: tenta de novo. */
export function RefundPixForm({ id }: { id: string }) {
  const [state, action] = useActionState(refundPixAction, undefined);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="id" value={id} />
      <SubmitButton variant="danger" pendingText="Devolvendo…">Devolver Pix ao cliente</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

function reportOrderError(id: string, error: string) {
  window.dispatchEvent(new CustomEvent('pedido:erro-status', { detail: { id, error } }));
}

/** Mantém o aviso mesmo quando a atualização remove o botão ou o pedido da lista. */
export function OrderStatusNotice({ id }: { id?: string }) {
  const [notice, setNotice] = useState<{ id: string; error: string } | null>(null);
  useEffect(() => {
    const listener = (event: Event) => {
      const detail = (event as CustomEvent<{ id: string; error: string }>).detail;
      if (detail && (!id || detail.id === id)) setNotice(detail);
    };
    window.addEventListener('pedido:erro-status', listener);
    return () => window.removeEventListener('pedido:erro-status', listener);
  }, [id]);
  if (!notice || (id && notice.id !== id)) return null;
  return <div className="mb-3 space-y-2"><FormMessage state={{ error: notice.error }} /><button type="button" className="text-sm underline" onClick={() => setNotice(null)}>Dispensar aviso</button></div>;
}
