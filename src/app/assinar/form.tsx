'use client';
import { useActionState, useState } from 'react';
import { Field, FormMessage, SubmitButton } from '@/components/ui/form';
import { formatCents } from '@/lib/money';
import { MONTHLY_PLANS, monthlyPlan, planRange, TRIAL_DAYS, type PlanCode } from '@/lib/monthly-pricing';
import { subscribeAction } from './actions';

export function SubscribeForm({ defaultPlan, defaultName, trial, trialEndLabel, firstInvoiceLabel, storeName }: {
  defaultPlan: PlanCode; defaultName: string; trial: boolean; trialEndLabel: string; firstInvoiceLabel: string; storeName: string;
}) {
  const [state, action] = useActionState(subscribeAction, undefined);
  const [plan, setPlan] = useState<string>(state?.values?.plano ?? defaultPlan);
  const chosen = monthlyPlan(plan) ?? MONTHLY_PLANS[0];
  // Radios não controlados (defaultChecked segue o estado): quando a tentativa é recusada, o React limpa o
  // formulário e cada campo volta ao valor padrão. Com `checked` controlado, o plano voltava ao da URL sem
  // aparecer na tela e a assinatura saía em outro plano.

  return (
    <form action={action} className="space-y-6" noValidate>
      <FormMessage state={state} />
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Quantos pedidos online você espera por mês?</legend>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {MONTHLY_PLANS.map(p => (
            <label key={p.code} className={`cursor-pointer rounded-xl border p-4 ${plan === p.code ? 'border-brand-600 ring-2 ring-brand-500' : 'border-stone-200 dark:border-stone-700'}`}>
              <input type="radio" name="plano" value={p.code} defaultChecked={plan === p.code} onChange={() => setPlan(p.code)} className="sr-only" />
              <span className="block font-semibold">{p.short}</span>
              <span className="mt-1 block text-lg font-semibold tabular-nums">{formatCents(p.cents)}<span className="text-sm font-normal text-stone-600 dark:text-stone-400">/mês</span></span>
              <span className="mt-1 block text-xs text-stone-600 dark:text-stone-400">{planRange(p)}</span>
            </label>
          ))}
        </div>
        <p className="mt-2 text-xs text-stone-600 dark:text-stone-400">Você não fica preso a um plano: a fatura de cada mês sai pelo plano da quantidade de pedidos online concluídos que você teve. Balcão, mesa e cancelados não contam. Passou do limite? Nada é bloqueado.</p>
      </fieldset>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Nome ou razão social" name="nome" required defaultValue={state?.values?.nome ?? defaultName} state={state} autoComplete="name" />
        <Field label="CPF ou CNPJ" name="documento" required inputMode="numeric" defaultValue={state?.values?.documento ?? ''} state={state}
          hint="Para emitir as faturas da mensalidade." />
      </div>

      <div className="rounded-xl bg-stone-50 p-4 text-sm dark:bg-stone-800/60" data-testid="resumo-assinatura">
        <p className="font-semibold">Resumo da assinatura de {storeName}</p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-stone-700 dark:text-stone-300">
          {trial ? <>
            <li><strong>Hoje você paga R$ 0,00.</strong> Os {TRIAL_DAYS} dias grátis vão até <strong>{trialEndLabel}</strong>, com tudo liberado.</li>
            <li>Depois do teste, a mensalidade é cobrada todo mês: <strong>{formatCents(chosen.cents)}</strong> no plano {chosen.short}, ou o plano que seus pedidos alcançarem.</li>
            <li>A primeira fatura fecha no início de <strong>{firstInvoiceLabel}</strong>, proporcional aos dias depois do teste, e vence 7 dias depois.</li>
            <li><strong>Cancele até {trialEndLabel} e não paga nada.</strong> O cancelamento é no próprio painel, em Plano e cobrança.</li>
          </> : <>
            <li>A mensalidade conta a partir de hoje: <strong>{formatCents(chosen.cents)}</strong> no plano {chosen.short}, ou o plano que seus pedidos alcançarem.</li>
            <li>A fatura deste mês fecha no início de <strong>{firstInvoiceLabel}</strong>, proporcional aos dias, e vence 7 dias depois.</li>
            <li>Você pode cancelar quando quiser, no painel, em Plano e cobrança.</li>
          </>}
        </ul>
      </div>

      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" name="aceite" value="1" required className="mt-0.5 size-5 rounded border-stone-300" />
        <span>Entendi como funciona a cobrança e aceito os <a href="/termos" target="_blank" className="underline">termos de uso</a>.</span>
      </label>

      <SubmitButton className="w-full" pendingText="Confirmando…">{trial ? `Começar ${TRIAL_DAYS} dias grátis` : 'Assinar'}</SubmitButton>
    </form>
  );
}
