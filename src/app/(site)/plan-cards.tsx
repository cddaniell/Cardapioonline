import { Check, Minus } from 'lucide-react';
import { ButtonLink } from '@/components/ui/button';
import { formatCents } from '@/lib/money';
import type { PublicPlan } from '@/server/plans';

const HIGHLIGHTS = ['pdv', 'cozinha', 'estoque', 'financeiro', 'whatsapp_api', 'dominio_proprio'] as const;
const LABEL: Record<(typeof HIGHLIGHTS)[number], string> = { pdv: 'PDV', cozinha: 'Tela da cozinha', estoque: 'Estoque', financeiro: 'Financeiro', whatsapp_api: 'WhatsApp Business API', dominio_proprio: 'Domínio próprio' };

export function PlanCards({ plans }: { plans: PublicPlan[] }) {
  if (!plans.length) return <p className="text-center text-stone-500">Planos em configuração.</p>;
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
      {plans.map(p => (
        <div key={p.code} className={`flex flex-col rounded-2xl border p-5 ${p.code === 'profissional' ? 'border-brand-500 ring-1 ring-brand-500' : 'border-stone-200 dark:border-stone-800'}`}>
          <p className="font-semibold">{p.name}</p>
          <p className="mt-2 text-2xl font-bold">{p.monthly_price_cents == null ? 'Sob consulta' : p.monthly_price_cents === 0 ? 'Grátis' : <>{formatCents(p.monthly_price_cents)}<span className="text-sm font-normal text-stone-500">/mês</span></>}</p>
          <p className="mt-2 min-h-12 text-sm text-stone-600 dark:text-stone-400">{p.description}</p>
          <p className="mt-3 text-sm">{p.features.produtos?.limit ? `Até ${p.features.produtos.limit} produtos` : 'Produtos ilimitados'}</p>
          <ul className="mt-3 flex-1 space-y-1.5 text-sm">
            {HIGHLIGHTS.map(k => (
              <li key={k} className={`flex items-center gap-2 ${p.features[k]?.enabled ? '' : 'text-stone-400'}`}>
                {p.features[k]?.enabled ? <Check className="size-4 text-emerald-600" aria-hidden /> : <Minus className="size-4" aria-hidden />}
                {LABEL[k]}<span className="sr-only">{p.features[k]?.enabled ? ' incluso' : ' não incluso'}</span>
              </li>
            ))}
          </ul>
          <ButtonLink href="/cadastro" variant={p.code === 'profissional' ? 'primary' : 'secondary'} className="mt-5 w-full">Começar</ButtonLink>
        </div>
      ))}
    </div>
  );
}
