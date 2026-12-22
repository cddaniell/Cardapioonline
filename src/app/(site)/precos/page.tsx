import { MONTHLY_PLANS } from '@/lib/monthly-pricing';
import { formatCents } from '@/lib/money';
import { monthlyBillingActive } from '@/server/billing/policy';
import type { Metadata } from 'next';
import { Check, X } from 'lucide-react';
import { ButtonLink } from '@/components/ui/button';
import { FeeExamples } from '@/components/fee-examples';
import { publicPricing } from '@/server/plans';
import { AVAILABLE } from '@/lib/availability';
import { Soon } from '@/components/soon';

export const metadata: Metadata = { title: 'Preços' };
export const dynamic = 'force-dynamic';

const INCLUDED = [
  'Cardápio online com link e QR Code',
  'Pedido pronto no WhatsApp da loja',
  'Painel de pedidos com aviso sonoro',
  'Robô do WhatsApp',
  'Funcionários com acesso por função',
  'Todos os recursos novos, conforme forem lançados',
];

const NO_FEE = ['Mensalidade', 'Taxa de adesão', 'Pedidos de balcão (PDV) e de mesa', 'Pedidos cancelados'];

export default async function PricingPage() {
  const active = monthlyBillingActive();
  const pricing = await publicPricing().catch(() => null);
  return (
    <div className="relative overflow-hidden">
      <div aria-hidden className="fundo-grade absolute inset-0 -z-10" />
      <div aria-hidden className="absolute left-1/2 top-0 -z-10 h-[360px] w-[720px] -translate-x-1/2 rounded-full bg-brand-500/15 blur-3xl" />
      <div className="mx-auto max-w-5xl px-4 py-20">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-sm font-semibold uppercase tracking-widest text-brand-600">Preços</p>
          <h1 className="mt-2 text-4xl font-extrabold tracking-tight text-balance sm:text-5xl">{active ? 'Planos mensais' : 'Modelo atual: você só paga quando vende.'}</h1>
          <p className="mt-4 text-lg text-stone-600 dark:text-stone-400">{active ? 'Mensalidades fixas. Pedidos novos sem comissão da plataforma.' : 'O modelo em vigor cobra um percentual dos pedidos online concluídos.'}</p>
        </div>

        {!active && (pricing ? (
          <div className="mx-auto mt-14 max-w-4xl rounded-[2rem] bg-gradient-to-br from-brand-500 via-orange-500 to-amber-400 p-px shadow-xl shadow-brand-600/10">
            <div className="grid gap-10 rounded-[calc(2rem-1px)] bg-white p-8 md:grid-cols-2 md:p-10 dark:bg-stone-950">
              <div>
                <span className="inline-flex rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700 dark:bg-brand-700/20 dark:text-brand-100">Plano único, tudo incluído</span>
                <p className="mt-5 flex items-end gap-2"><span className="text-6xl font-extrabold tracking-tight">R$ 0</span><span className="pb-2 text-stone-500">por mês</span></p>
                <p className="mt-3 text-sm text-stone-500">Taxa padrão</p>
                <p className="mt-0.5 text-xl font-semibold">{pricing.description}</p>
                <ButtonLink href="/cadastro" size="lg" className="mt-8 w-full rounded-full">Criar conta</ButtonLink>
                <ul className="mt-8 space-y-2.5 text-sm">
                  {INCLUDED.map(t => <li key={t} className="flex items-center gap-2"><Check className="size-4 shrink-0 text-emerald-600" aria-hidden />{t}</li>)}
                </ul>
              </div>
              <div className="space-y-6">
                <div className="rounded-2xl bg-stone-50 p-6 ring-1 ring-stone-200 dark:bg-stone-900 dark:ring-stone-800">
                  <p className="mb-3 text-sm font-semibold">Exemplos de taxa por pedido</p>
                  <FeeExamples profile={pricing.profile} />
                </div>
                <div className="rounded-2xl p-6 ring-1 ring-stone-200 dark:ring-stone-800">
                  <p className="mb-3 text-sm font-semibold">Você não paga por</p>
                  <ul className="space-y-2 text-sm">
                    {NO_FEE.map(t => <li key={t} className="flex items-center gap-2"><X className="size-4 shrink-0 text-stone-400" aria-hidden />{t}</li>)}
                  </ul>
                </div>
              </div>
            </div>
          </div>
        ) : <p className="mx-auto mt-10 max-w-xl rounded-2xl bg-stone-100 p-5 text-center dark:bg-stone-900">A taxa está sendo definida. Fale com o suporte.</p>)}

        <section aria-labelledby="planos-mensais" className="mx-auto mt-14 max-w-4xl">
          <h2 id="planos-mensais" className="text-2xl font-bold">{active ? 'Mensalidades 2.0' : 'Mensalidades 2.0 em preparação'}</h2>
          {!active && <p className="mt-2 text-sm text-stone-600 dark:text-stone-400">Valores mensais previstos para a nova oferta.</p>}
          <ul className="mt-5 grid gap-4 sm:grid-cols-3">
            {MONTHLY_PLANS.map(plan => <li key={plan.code} className="rounded-xl border border-stone-200 bg-white p-5 dark:border-stone-800 dark:bg-stone-900">
              <h3 className="font-semibold">{plan.name}</h3>
              <p className="mt-2 text-2xl font-bold">{formatCents(plan.cents)} <span className="text-sm font-normal">/ mês</span></p>
            </li>)}
          </ul>
        </section>
        {!active && <div className="mx-auto mt-20 max-w-3xl">
          <h2 className="text-2xl font-bold tracking-tight">Como funciona</h2>
          <ul className="mt-6 grid gap-3 sm:grid-cols-2">
            {[
              <>Todos os recursos ficam disponíveis para todos os estabelecimentos, conforme forem lançados.</>,
              <>A taxa é calculada sobre cada pedido <strong>concluído</strong> feito pelo <strong>cardápio online</strong>.</>,
              <>Pedidos de balcão (PDV) e de mesas <strong>não pagam taxa</strong>.</>,
              <>Pedidos cancelados não pagam taxa.</>,
              <>Não há teto mensal de taxa por enquanto.</>,
              <>As taxas do mês são somadas em uma fatura mensal, com o extrato pedido a pedido.{!AVAILABLE.faturaTaxas && <> <Soon className="ml-1" /></>}</>,
              <>Condições diferentes podem ser combinadas para redes e grandes volumes.</>,
            ].map((t, i) => (
              <li key={i} className="flex gap-3 rounded-2xl bg-stone-50 p-4 text-sm text-stone-700 ring-1 ring-stone-200 dark:bg-stone-900/60 dark:text-stone-300 dark:ring-stone-800">
                <Check className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden /><span>{t}</span>
              </li>
            ))}
          </ul>
        </div>}
      </div>
    </div>
  );
}
