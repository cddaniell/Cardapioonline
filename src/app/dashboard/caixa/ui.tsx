'use client';
import { useActionState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { Field, FormMessage, SubmitButton } from '@/components/ui/form';
import { closeCashAction, cashMovementAction, openCashAction } from './actions';

/** Erro de "já mudou" (caixa fechado/aberto por outra pessoa): atualiza a tela. */
function useRefreshOnConflict(state: { error?: string; fields?: unknown } | undefined) {
  const router = useRouter();
  useEffect(() => { if (state?.error && !state.fields) router.refresh(); }, [state, router]);
}

export function OpenCashForm() {
  const [state, action] = useActionState(openCashAction, undefined);
  useRefreshOnConflict(state);
  return (
    <form action={action} className="space-y-3" data-testid="form-abrir-caixa">
      <Field label="Fundo de troco (R$)" name="opening" state={state} inputMode="decimal" placeholder="100,00" hint="Dinheiro que fica na gaveta para dar troco. Pode ser 0." />
      <SubmitButton size="lg" pendingText="Abrindo…">Abrir caixa</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

export function MovementForm({ sessionId, kind }: { sessionId: string; kind: 'sangria' | 'suprimento' }) {
  const [state, action] = useActionState(cashMovementAction, undefined);
  const form = useRef<HTMLFormElement>(null);
  useRefreshOnConflict(state);
  useEffect(() => { if (state?.ok) form.current?.reset(); }, [state]);
  const label = kind === 'sangria' ? 'Sangria' : 'Suprimento';
  return (
    <form ref={form} action={action} className="space-y-3" data-testid={`form-${kind}`}>
      <input type="hidden" name="sessionId" value={sessionId} />
      <input type="hidden" name="kind" value={kind} />
      <Field label={`Valor da ${kind === 'sangria' ? 'sangria' : 'entrada'} (R$)`} name="amount" state={state} inputMode="decimal" placeholder="50,00" />
      <Field label="Motivo" name="reason" state={state} maxLength={200}
        placeholder={kind === 'sangria' ? 'Ex.: depósito no banco, pagamento do gás' : 'Ex.: mais troco'} />
      <SubmitButton variant="secondary" pendingText="Salvando…">Registrar {label.toLowerCase()}</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

export function CloseCashForm({ sessionId }: { sessionId: string }) {
  const [state, action] = useActionState(closeCashAction, undefined);
  useRefreshOnConflict(state);
  return (
    <form action={action} className="space-y-3" data-testid="form-fechar-caixa">
      <input type="hidden" name="sessionId" value={sessionId} />
      <Field label="Dinheiro contado na gaveta (R$)" name="counted" state={state} inputMode="decimal" placeholder="0,00" hint="Conte notas e moedas, inclusive o fundo de troco." />
      <Field label="Observação (obrigatória se sobrar ou faltar)" name="note" state={state} maxLength={300} />
      <SubmitButton size="lg" pendingText="Fechando…">Fechar caixa</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}
