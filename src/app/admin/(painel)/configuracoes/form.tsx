'use client';
import { useActionState, useId } from 'react';
import { FormMessage, SubmitButton } from '@/components/ui/form';
import { saveBrandAction } from './actions';

const input = 'h-11 w-full rounded-lg border-0 px-3 ring-1 ring-stone-300 dark:bg-stone-950 dark:ring-stone-700';

export function BrandForm({ nome, emailSuporte, whatsappSuporte }: { nome: string; emailSuporte: string; whatsappSuporte: string }) {
  const [state, action] = useActionState(saveBrandAction, undefined);
  const uid = useId();
  const v = (k: string, d: string) => state?.values?.[k] ?? d;
  return (
    <form action={action} className="space-y-3" data-testid="form-marca">
      <div>
        <label htmlFor={`${uid}-nome`} className="block text-sm font-medium">Nome da plataforma</label>
        <input id={`${uid}-nome`} name="nome" required maxLength={40} defaultValue={v('nome', nome)} className={input} />
        <p className="mt-1 text-xs text-stone-500">Aparece no topo do site, do painel das lojas e no título das páginas.</p>
        {state?.fields?.nome && <p className="text-sm text-red-700">{state.fields.nome}</p>}
      </div>
      <div>
        <label htmlFor={`${uid}-email`} className="block text-sm font-medium">E-mail de suporte</label>
        <input id={`${uid}-email`} name="emailSuporte" type="email" maxLength={120} defaultValue={v('emailSuporte', emailSuporte)} className={input} />
        {state?.fields?.emailSuporte && <p className="text-sm text-red-700">{state.fields.emailSuporte}</p>}
      </div>
      <div>
        <label htmlFor={`${uid}-wa`} className="block text-sm font-medium">WhatsApp de suporte</label>
        <input id={`${uid}-wa`} name="whatsappSuporte" inputMode="tel" maxLength={20} placeholder="(11) 98888-7777" defaultValue={v('whatsappSuporte', whatsappSuporte)} className={input} />
        <p className="mt-1 text-xs text-stone-500">O e-mail e o WhatsApp aparecem no fim do site e na política de privacidade.</p>
        {state?.fields?.whatsappSuporte && <p className="text-sm text-red-700">{state.fields.whatsappSuporte}</p>}
      </div>
      <SubmitButton pendingText="Salvando…">Salvar</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}
