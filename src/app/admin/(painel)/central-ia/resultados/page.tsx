import type { Metadata } from 'next';
import { Badge, Card, PageHeader, Stat } from '@/components/ui/card';
import { withPlatform } from '@/server/db';
import { requirePlatformAdmin } from '@/server/auth/next';
import { billingMetrics } from '@/server/billing/invoices';
import { spent } from '@/server/central-ia/settings';
import { centralLinks, resultsBySource } from '@/server/central-ia/results';
import { formatCents } from '@/lib/money';
import { formatUsd } from '@/lib/ai-cost';

export const metadata: Metadata = { title: 'Resultados' };
const GOALS = [10, 30, 50, 100];
const LINK = { conectada: ['Conectada', 'success'], pendente: ['Pendente', 'warning'], indisponivel: ['Indisponível', 'neutral'] } as const;

export default async function Results() {
  await requirePlatformAdmin(['superadmin']);
  const [b, cost, sources, f] = await withPlatform(async tx => [await billingMetrics(tx), await spent(tx), await resultsBySource(tx), (await tx`
    SELECT count(*)::int AS total, count(*) FILTER (WHERE stage IN ('qualificado', 'demo_agendada', 'demo_feita', 'proposta', 'cliente'))::int AS qualificados,
           count(*) FILTER (WHERE stage IN ('demo_feita', 'proposta', 'cliente'))::int AS demos, count(*) FILTER (WHERE stage = 'cliente')::int AS clientes FROM sales_leads`)[0]] as const);
  const goal = GOALS.find(g => b.active < g) ?? 100;
  return (
    <div className="space-y-8">
      <PageHeader title="Resultados" description="Só números reais do sistema. O que não dá para medir ainda aparece como não disponível." />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Receita mensal prevista" value={formatCents(b.mrrCents)} hint={`${b.active} loja(s) pagando`} />
        <Stat label="Em teste grátis" value={b.trial} />
        <Stat label="Interessados" value={f.total} hint={`${f.qualificados} qualificado(s) agora`} />
        <Stat label="Passaram da demonstração" value={f.demos} hint={f.total ? `${f.clientes} de ${f.total} viraram clientes` : undefined} />
        <Stat label="Custo da equipe de IA no mês" value={formatUsd(cost.month)} />
        <Stat label="Anúncios" value="R$ 0" hint="nenhum investimento autorizado" />
        <Stat label="Alcance e cliques" value="—" hint="não disponível: Instagram não conectado" />
        <Stat label="Custo por cliente" value="—" hint="não disponível: sem investimento registrado" />
      </div>
      <Card>
        <h2 className="font-semibold">Meta atual: {goal} lojas assinantes</h2>
        <p className="mt-1 text-sm">Hoje: {b.active}. As metas são 10, 30, 50 e 100 lojas pagando. Meta não é resultado.</p>
        <progress value={Math.min(b.active, goal)} max={goal} aria-label={`${b.active} de ${goal} lojas`} className="mt-3 h-2 w-full accent-brand-600" />
      </Card>
      <section aria-labelledby="h-origem"><h2 id="h-origem" className="mb-3 text-lg font-semibold">De onde vêm as contas</h2>
        {!sources.length ? <Card className="text-sm">Nenhuma conta com origem registrada. Use os links rastreáveis do calendário.</Card> :
          <Card className="overflow-x-auto p-0" tabIndex={0} role="region" aria-label="Contas por origem"><table className="w-full min-w-[32rem] text-left text-sm"><thead className="border-b border-stone-200 dark:border-stone-800"><tr>{['Origem', 'Campanha', 'Contas', 'Lojas', 'Já pagaram'].map(h => <th key={h} className="px-4 py-3">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800">{sources.map(s => <tr key={`${s.source}-${s.campaign}`}><td className="px-4 py-2">{s.source}</td><td className="px-4 py-2">{s.campaign ?? '—'}</td><td className="px-4 py-2 tabular-nums">{s.contas}</td><td className="px-4 py-2 tabular-nums">{s.lojas}</td><td className="px-4 py-2 tabular-nums">{s.pagantes}</td></tr>)}</tbody></table></Card>}
      </section>
      <section aria-labelledby="h-conexoes"><h2 id="h-conexoes" className="mb-3 text-lg font-semibold">Conexões</h2>
        <ul className="grid gap-3 sm:grid-cols-2" data-testid="conexoes">{centralLinks().map(l => <li key={l.name}><Card className="h-full p-4 text-sm"><div className="flex justify-between gap-2"><p className="font-semibold">{l.name}</p><Badge tone={LINK[l.state][1]}>{LINK[l.state][0]}</Badge></div><p className="mt-1">{l.detail}</p></Card></li>)}</ul>
      </section>
    </div>
  );
}
