import type { Metadata } from 'next';
import { ButtonLink } from '@/components/ui/button';
import { FeeExamples } from '@/components/fee-examples';
import { publicPricing } from '@/server/plans';
import { AVAILABLE } from '@/lib/availability';
import { Soon } from '@/components/soon';

export const metadata: Metadata = { title: 'Preços' };
export const dynamic = 'force-dynamic';

export default async function PricingPage() {
  const pricing = await publicPricing().catch(() => null);
  return (
    <div className="mx-auto max-w-3xl px-4 py-16">
      <h1 className="text-4xl font-bold tracking-tight">Preços</h1>
      <p className="mt-3 text-lg text-stone-600 dark:text-stone-400">Sem mensalidade e sem taxa de adesão. A plataforma cobra um percentual dos pedidos.</p>
      {pricing ? (
        <div className="mt-8 grid gap-6 rounded-2xl border border-brand-500 p-6 ring-1 ring-brand-500 sm:grid-cols-2">
          <div>
            <p className="text-sm text-stone-500">Taxa padrão</p>
            <p className="mt-1 text-xl font-semibold">{pricing.description}</p>
            <ButtonLink href="/cadastro" className="mt-6">Criar conta</ButtonLink>
          </div>
          <FeeExamples profile={pricing.profile} />
        </div>
      ) : <p className="mt-8 rounded-lg bg-stone-100 p-4 dark:bg-stone-900">A taxa está sendo definida. Fale com o suporte.</p>}
      <h2 className="mt-12 text-2xl font-semibold">Como funciona</h2>
      <ul className="mt-4 list-disc space-y-2 pl-5 text-stone-700 dark:text-stone-300">
        <li>Todos os recursos ficam disponíveis para todos os estabelecimentos, conforme forem lançados.</li>
        <li>A taxa é calculada sobre cada pedido <strong>concluído</strong> feito pelo <strong>cardápio online</strong>.</li>
        <li>Pedidos de balcão (PDV) e de mesas <strong>não pagam taxa</strong>.</li>
        <li>Pedidos cancelados não pagam taxa.</li>
        <li>Não há teto mensal de taxa por enquanto.</li>
        <li>As taxas do mês são somadas em uma fatura mensal, com o extrato pedido a pedido.{!AVAILABLE.faturaTaxas && <> <Soon className="ml-1" /></>}</li>
        <li>Condições diferentes podem ser combinadas para redes e grandes volumes.</li>
      </ul>
    </div>
  );
}
