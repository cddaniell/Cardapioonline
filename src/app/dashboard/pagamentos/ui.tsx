'use client';
import { useActionState, useId } from 'react';
import { FormMessage, SubmitButton } from '@/components/ui/form';
import { connectAsaasAction, disconnectAsaasAction, togglePixAction } from './actions';

const input = 'h-11 w-full rounded-lg border-0 px-3 ring-1 ring-stone-300 dark:bg-stone-950 dark:ring-stone-700';

export function ConnectForm({ reconnect }: { reconnect?: boolean }) {
  const [state, action] = useActionState(connectAsaasAction, undefined);
  const uid = useId();
  return (
    <form action={action} className="space-y-3" data-testid="form-asaas">
      <div>
        <label htmlFor={`${uid}-chave`} className="block text-sm font-medium">Chave de API do Asaas</label>
        <input id={`${uid}-chave`} name="apiKey" type="password" autoComplete="off" required minLength={20} maxLength={300} className={input} />
        <p className="mt-1 text-xs text-stone-500">No Asaas: Integrações → Chave de API → Gerar chave. Ela fica guardada com criptografia e nunca aparece de novo aqui.</p>
      </div>
      <div>
        <label htmlFor={`${uid}-email`} className="block text-sm font-medium">E-mail para o Asaas avisar se algo falhar</label>
        <input id={`${uid}-email`} name="email" type="email" required maxLength={200} defaultValue={state?.values?.email} key={state?.values?.email} className={input} />
      </div>
      <SubmitButton pendingText="Conferindo com o Asaas…">{reconnect ? 'Trocar a chave' : 'Conectar conta Asaas'}</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

export function ToggleForm({ enabled }: { enabled: boolean }) {
  const [state, action] = useActionState(togglePixAction, undefined);
  return (
    <form action={action}>
      <input type="hidden" name="enabled" value={enabled ? '0' : '1'} />
      <SubmitButton variant={enabled ? 'secondary' : 'primary'}>{enabled ? 'Desligar Pix online' : 'Ligar Pix online'}</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

export function DisconnectForm() {
  const [state, action] = useActionState(disconnectAsaasAction, undefined);
  return (
    <details className="text-sm">
      <summary className="cursor-pointer py-2 text-stone-600 underline dark:text-stone-400">Desconectar a conta…</summary>
      <form action={action} className="space-y-2">
        <p>O Pix online sai do cardápio. O dinheiro que já está no Asaas continua na sua conta de lá.</p>
        <SubmitButton size="sm" variant="danger">Desconectar</SubmitButton>
        <FormMessage state={state} />
      </form>
    </details>
  );
}
