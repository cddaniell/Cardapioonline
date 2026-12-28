import { MONTHLY_PLANS, aiDailyLabel, planRange, TRIAL_DAYS } from '@/lib/monthly-pricing';
import { formatCents } from '@/lib/money';
import type { Metadata } from 'next';
import { Check, X } from 'lucide-react';
import { ButtonLink } from '@/components/ui/button';

export const metadata: Metadata = { title: 'Preços' };

const INCLUDED = [
  'Cardápio online com link e QR Code',
  'Pedido pronto no WhatsApp da loja',
  'Painel de pedidos com aviso sonoro',
  'PDV de balcão, mesas e tela da cozinha',
  'Robô do WhatsApp com IA',
  'Estoque, caixa, financeiro e relatórios',
  'Funcionários com acesso por função',
  'Todos os recursos novos, conforme forem lançados',
];

const NO_FEE = ['Taxa por pedido', 'Taxa de adesão', 'Fidelidade: cancele quando quiser', 'Bloqueio se passar do limite'];

export default function PricingPage() {
  return (
    <div className="relative overflow-hidden">
      <div aria-hidden className="fundo-grade absolute inset-0 -z-10" />
      <div aria-hidden className="absolute left-1/2 top-0 -z-10 h-[360px] w-[720px] -translate-x-1/2 rounded-full bg-brand-500/15 blur-3xl" />
      <div className="mx-auto max-w-5xl px-4 py-20">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-sm font-semibold uppercase tracking-widest text-brand-600 dark:text-neon">Preços</p>
          <h1 className="mt-2 text-4xl font-extrabold tracking-tight text-balance sm:text-5xl">{TRIAL_DAYS} dias grátis. Depois, um plano do tamanho da sua loja.</h1>
          <p className="mt-4 text-lg text-stone-600 dark:text-stone-400">Mensalidade fixa, sem taxa por pedido. Todos os planos têm todos os recursos: muda só a quantidade de pedidos online por mês.</p>
        </div>

        <ul className="mt-14 grid gap-5 md:grid-cols-3" data-testid="planos">
          {MONTHLY_PLANS.map((plan, i) => (
            <li key={plan.code} className={`flex flex-col rounded-[1.5rem] bg-white p-7 ring-1 dark:bg-stone-950 ${i === 1 ? 'ring-2 ring-brand-500 shadow-xl shadow-brand-600/10' : 'ring-stone-200 dark:ring-stone-800'}`}>
              {i === 1 && <span className="mb-3 inline-flex w-fit rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700 dark:bg-brand-700/20 dark:text-brand-100">Mais escolhido</span>}
              <h2 className="text-xl font-bold">{plan.short}</h2>
              <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">{planRange(plan)}</p>
              <p className="mt-5 flex items-end gap-1"><span className="text-4xl font-extrabold tracking-tight tabular-nums">{formatCents(plan.cents)}</span><span className="pb-1 text-stone-600 dark:text-stone-400">/mês</span></p>
              <p className="mt-2 text-sm text-stone-600 dark:text-stone-400">IA do WhatsApp: {aiDailyLabel(plan.aiDaily)}</p>
              <ButtonLink href={`/cadastro?plano=${plan.code}`} size="lg" variant={i === 1 ? 'primary' : 'secondary'} className="mt-6 w-full rounded-full">{TRIAL_DAYS} dias grátis</ButtonLink>
            </li>
          ))}
        </ul>

        <div className="mx-auto mt-10 grid max-w-4xl gap-6 md:grid-cols-2">
          <div className="rounded-2xl bg-stone-50 p-6 ring-1 ring-stone-200 dark:bg-stone-900 dark:ring-stone-800">
            <p className="mb-3 text-sm font-semibold">Tudo incluído em todos os planos</p>
            <ul className="space-y-2.5 text-sm">
              {INCLUDED.map(t => <li key={t} className="flex items-center gap-2"><Check className="size-4 shrink-0 text-emerald-600" aria-hidden />{t}</li>)}
            </ul>
          </div>
          <div className="rounded-2xl p-6 ring-1 ring-stone-200 dark:ring-stone-800">
            <p className="mb-3 text-sm font-semibold">Você não paga por</p>
            <ul className="space-y-2 text-sm">
              {NO_FEE.map(t => <li key={t} className="flex items-center gap-2"><X className="size-4 shrink-0 text-stone-400" aria-hidden />{t}</li>)}
            </ul>
          </div>
        </div>

        <div className="mx-auto mt-20 max-w-3xl">
          <h2 className="text-2xl font-bold tracking-tight">Como funciona</h2>
          <ul className="mt-6 grid gap-3 sm:grid-cols-2">
            {[
              <>Você cria a conta, cadastra a loja e escolhe o plano. Os <strong>{TRIAL_DAYS} dias grátis</strong> começam aí, com tudo liberado.</>,
              <>Cancele antes do fim do teste e <strong>não paga nada</strong>. O cancelamento é no próprio painel.</>,
              <>Contam para o plano os pedidos do <strong>cardápio online</strong> e do WhatsApp <strong>concluídos</strong>. Balcão, mesa e cancelados não contam.</>,
              <>Passou do limite? <strong>Nada é bloqueado.</strong> Avisamos quando chegar perto, e a fatura do mês sai no plano da quantidade de pedidos que você teve.</>,
              <>Teve um mês mais fraco? A fatura cai para o plano menor sozinha.</>,
              <>A fatura fecha no início do mês seguinte e vence 7 dias depois. O primeiro mês é proporcional aos dias depois do teste.</>,
            ].map((t, i) => (
              <li key={i} className="flex gap-3 rounded-2xl bg-stone-50 p-4 text-sm text-stone-700 ring-1 ring-stone-200 dark:bg-stone-900/60 dark:text-stone-300 dark:ring-stone-800">
                <Check className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden /><span>{t}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
