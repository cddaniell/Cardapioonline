'use client';
import { useActionState, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { MessageCircle } from 'lucide-react';
import { FormMessage, SubmitButton } from '@/components/ui/form';
import { ACTION_LABEL, type OrderStatus } from '@/lib/order-status';
import { cancelOrderAction, changeStatusAction, customerBlockAction, refundPixAction, testOrderAction } from './actions';

const PRINT_KEY = 'imprimir-ao-aceitar';

/** Liga ou desliga, neste aparelho, a impressão do pedido assim que ele é aceito. */
export function PrintOnAccept() {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => { setOn(localStorage.getItem(PRINT_KEY) === '1'); }, []);
  if (on === null) return null;
  return (
    <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm" data-testid="imprimir-ao-aceitar">
      <input type="checkbox" className="size-5 accent-brand-600" checked={on}
        onChange={e => { localStorage.setItem(PRINT_KEY, e.target.checked ? '1' : '0'); setOn(e.target.checked); }} />
      Imprimir o pedido ao aceitar <span className="text-stone-600 dark:text-stone-400">(neste aparelho)</span>
    </label>
  );
}

const WA_KEY = 'whatsapp-ao-mudar';

/**
 * Liga ou desliga, neste aparelho, abrir o WhatsApp com o aviso pronto ao mudar a etapa do pedido.
 * Sem a API da Meta: usa o link oficial do WhatsApp e o funcionário só toca em Enviar.
 */
export function WhatsappOnChange() {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => { setOn(localStorage.getItem(WA_KEY) === '1'); }, []);
  if (on === null) return null;
  return (
    <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm" data-testid="whatsapp-ao-mudar">
      <input type="checkbox" className="size-5 accent-brand-600" checked={on}
        onChange={e => { localStorage.setItem(WA_KEY, e.target.checked ? '1' : '0'); setOn(e.target.checked); }} />
      Abrir o WhatsApp com o aviso ao mudar a etapa <span className="text-stone-600 dark:text-stone-400">(neste aparelho)</span>
    </label>
  );
}

/** Botão grande que leva o pedido ao próximo passo. Se outra pessoa já mexeu, recusa e atualiza a tela. */
export function StatusButton({ id, seen, to, size = 'lg', className, notify }: { id: string; seen: OrderStatus; to: OrderStatus; size?: 'md' | 'lg'; className?: string; notify?: string | null }) {
  const [state, action] = useActionState(changeStatusAction, undefined);
  const router = useRouter();
  useEffect(() => { if (state?.error) router.refresh(); }, [state, router]);
  return (
    <form action={action} className={className} onSubmit={() => {
      // Impressão ao aceitar (escolha deste aparelho): abre no clique, senão o navegador bloqueia a janela.
      if (to === 'confirmado' && localStorage.getItem(PRINT_KEY) === '1') window.open(`/imprimir/pedido/${id}`, '_blank');
      // Aviso pelo WhatsApp do aparelho (sem a Meta): abre a conversa com a mensagem da nova etapa já escrita.
      else if (notify && localStorage.getItem(WA_KEY) === '1') window.open(notify, '_blank', 'noopener');
    }}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="seen" value={seen} />
      <input type="hidden" name="to" value={to} />
      <SubmitButton size={size} className="w-full" pendingText="Salvando…">{ACTION_LABEL[to] ?? to}</SubmitButton>
      {state?.error && <div className="mt-2"><FormMessage state={state} /></div>}
    </form>
  );
}

/** Cancelamento: fica escondido atrás de um toque e exige o motivo (o cliente vê o motivo). */
export function CancelForm({ id, seen }: { id: string; seen: OrderStatus }) {
  const [state, action] = useActionState(cancelOrderAction, undefined);
  const router = useRouter();
  useEffect(() => { if (state?.error && !state.fields) router.refresh(); }, [state, router]);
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
        {state?.error && !state.fields && <FormMessage state={state} />}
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

/** Bloquear a conta do cliente nesta loja (trote, calote, golpe). Ela não consegue mais pedir aqui. */
export function CustomerBlockForm({ id, blocked, reason }: { id: string; blocked: boolean; reason: string | null }) {
  const [state, action] = useActionState(customerBlockAction, undefined);
  if (blocked) return (
    <form action={action} className="space-y-2 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-900 dark:bg-red-950 dark:text-red-200" data-testid="cliente-bloqueado">
      <p>Cliente bloqueado nesta loja. Motivo: {reason}</p>
      <input type="hidden" name="id" value={id} /><input type="hidden" name="bloquear" value="0" />
      <SubmitButton size="sm" variant="secondary" pendingText="Liberando…">Liberar cliente</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
  return (
    <details className="rounded-xl ring-1 ring-stone-200 dark:ring-stone-800" data-testid="bloquear-cliente">
      <summary className="cursor-pointer list-none px-4 py-3 text-sm font-medium">Bloquear este cliente…</summary>
      <form action={action} className="space-y-3 px-4 pb-4">
        <p className="text-sm text-stone-600 dark:text-stone-400">Use em caso de trote, calote ou golpe. A conta não consegue mais pedir nesta loja.</p>
        <input type="hidden" name="id" value={id} /><input type="hidden" name="bloquear" value="1" />
        <label htmlFor="motivo-bloqueio" className="block text-sm font-medium">Motivo (fica registrado)</label>
        <input id="motivo-bloqueio" name="motivo" required minLength={3} maxLength={300} placeholder="Ex.: pedido falso, endereço inexistente"
          className="h-12 w-full rounded-lg border-0 px-3 ring-1 ring-stone-300 dark:bg-stone-950 dark:ring-stone-700" />
        <SubmitButton variant="danger" pendingText="Bloqueando…">Bloquear cliente</SubmitButton>
        <FormMessage state={state} />
      </form>
    </details>
  );
}
