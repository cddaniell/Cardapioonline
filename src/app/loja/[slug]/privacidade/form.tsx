'use client';
import { useActionState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { PRIVACY_DEADLINE_DAYS, PRIVACY_KIND } from '@/lib/privacy';
import { submitPrivacyAction, type PrivacyState } from './actions';

const input = 'mt-1 block h-14 w-full rounded-xl border-0 bg-white px-4 text-[17px] ring-1 ring-stone-400 focus:ring-2 focus:ring-stone-900 dark:bg-graphite';

export function PrivacyForm({ slug }: { slug: string }) {
  const [state, action, pending] = useActionState(submitPrivacyAction.bind(null, slug), undefined as PrivacyState);
  if (state?.ok) {
    return (
      <div role="status" className="space-y-2 rounded-2xl bg-emerald-50 p-5 ring-1 ring-emerald-200 dark:bg-emerald-950/40 dark:ring-emerald-800" data-testid="protocolo-privacidade">
        <p className="flex items-center gap-2 text-lg font-bold text-emerald-900 dark:text-emerald-200"><CheckCircle2 className="size-6" aria-hidden />Pedido enviado</p>
        <p>Protocolo: <strong className="font-mono text-xl tracking-wider">{state.protocol}</strong></p>
        <p className="text-stone-700 dark:text-stone-300">Guarde este número. A loja vai falar com você pelo WhatsApp em até {PRIVACY_DEADLINE_DAYS} dias.</p>
      </div>
    );
  }
  const err = state && !state.ok ? state : null;
  const v = err?.values ?? {};
  return (
    <form action={action} className="space-y-4 rounded-2xl bg-white p-5 ring-1 ring-stone-200 dark:bg-graphite dark:ring-stone-800" noValidate>
      <fieldset>
        <legend className="font-semibold">O que você quer?</legend>
        <div className="mt-2 grid gap-2">
          {(Object.keys(PRIVACY_KIND) as (keyof typeof PRIVACY_KIND)[]).map(k => (
            <label key={k} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-3 ring-1 ring-stone-300 has-[:checked]:ring-2 has-[:checked]:ring-stone-900 dark:ring-stone-700">
              <input type="radio" name="kind" value={k} defaultChecked={(v.kind ?? 'acesso') === k} className="size-5" />{PRIVACY_KIND[k]}
            </label>
          ))}
        </div>
        {err?.fields?.kind && <p className="mt-1 text-red-700 dark:text-red-300">{err.fields.kind}</p>}
      </fieldset>
      <div>
        <label htmlFor="pv-nome" className="font-semibold">Seu nome</label>
        <input id="pv-nome" name="name" autoComplete="name" defaultValue={v.name} maxLength={80} className={input} aria-invalid={!!err?.fields?.name} />
        {err?.fields?.name && <p className="mt-1 text-red-700 dark:text-red-300">{err.fields.name}</p>}
      </div>
      <div>
        <label htmlFor="pv-tel" className="font-semibold">Telefone usado nos pedidos (com DDD)</label>
        <input id="pv-tel" name="phone" type="tel" inputMode="tel" autoComplete="tel" defaultValue={v.phone} className={input} aria-invalid={!!err?.fields?.phone} />
        {err?.fields?.phone && <p className="mt-1 text-red-700 dark:text-red-300">{err.fields.phone}</p>}
      </div>
      <div>
        <label htmlFor="pv-msg" className="font-semibold">Mensagem (opcional)</label>
        <textarea id="pv-msg" name="message" defaultValue={v.message} maxLength={500} rows={3} className="mt-1 block w-full rounded-xl border-0 bg-white px-4 py-3 text-[17px] ring-1 ring-stone-400 focus:ring-2 focus:ring-stone-900 dark:bg-graphite" />
      </div>
      {err && <p role="alert" className="rounded-xl bg-red-50 px-4 py-2 text-red-800 dark:bg-red-950/40 dark:text-red-300">{err.error}</p>}
      <button type="submit" disabled={pending} className="h-14 w-full rounded-2xl bg-stone-900 text-lg font-semibold text-white disabled:opacity-60">{pending ? 'Enviando…' : 'Enviar pedido'}</button>
    </form>
  );
}
