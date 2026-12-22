import type { Metadata } from 'next';
import Link from 'next/link';
import { Download, Lightbulb } from 'lucide-react';
import { Card, EmptyState, PageHeader, Stat } from '@/components/ui/card';
import { requireTenant } from '@/server/auth/next';
import { managementAiEnabled } from '@/server/reports/insights';
import { hasFeature } from '@/server/authz/entitlements';
import { InsightCard } from './insight-card';
import { can } from '@/server/authz/access';
import { withTenant } from '@/server/db';
import { storeForOrders } from '@/server/orders/admin';
import { CHANNEL_LABEL, fillDays, isPeriod, PERIODS, periodBounds, salesReport, type Period } from '@/server/reports/service';
import { formatCents } from '@/lib/money';
import { PAYMENT_LABEL } from '@/lib/order-status';
import { cn } from '@/lib/cn';
import { Bars, ShareRow } from './bars';

export const metadata: Metadata = { title: 'Relatórios' };
export const dynamic = 'force-dynamic';

const shortDay = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ periodo?: string }> }) {
  const { access } = await requireTenant();
  if (!can(access, 'relatorios.exportar')) {
    return <><PageHeader title="Relatórios" /><EmptyState title="Seu papel não permite ver os relatórios.">Peça acesso ao responsável pelo estabelecimento.</EmptyState></>;
  }
  const sp = await searchParams;
  const period: Period = isPeriod(sp.periodo) ? sp.periodo : '7d';
  const now = new Date();
  const { r, days } = await withTenant(access.tenantId, async tx => {
    const store = await storeForOrders(tx);
    const { start, end } = periodBounds(period, now, store.timezone);
    const r = await salesReport(tx, store.id, store.timezone, start, end);
    return { r, days: fillDays(r.byDay, start, end, store.timezone) };
  });
  const hours = Array.from({ length: 24 }, (_, h) => ({ hour: h, orders: r.byHour.find(x => x.hour === h)?.orders ?? 0 }));
  const peak = [...hours].sort((a, b) => b.orders - a.orders)[0];
  const best = [...days].sort((a, b) => b.revenueCents - a.revenueCents)[0];
  const delivery = r.byFulfillment.find(f => f.fulfillment === 'entrega')?.orders ?? 0;
  const online = r.byFulfillment.reduce((n, f) => n + f.orders, 0);

  return (
    <>
      <PageHeader title="Relatórios" description="Vendas, horários de movimento e produtos campeões. Pedidos de teste e cancelados não entram."
        actions={<a href={`/dashboard/relatorios/exportar?periodo=${period}`} className="inline-flex h-11 items-center gap-2 rounded-lg px-4 font-medium ring-1 ring-stone-300 hover:bg-stone-50 dark:ring-stone-700 dark:hover:bg-stone-800"><Download className="size-4" aria-hidden />Baixar planilha (CSV)</a>} />

      <nav aria-label="Período" className="mb-6 flex flex-wrap gap-2">
        {(Object.keys(PERIODS) as Period[]).map(p => (
          <Link key={p} href={`/dashboard/relatorios?periodo=${p}`} aria-current={p === period ? 'page' : undefined}
            className={cn('inline-flex h-10 items-center rounded-full px-4 text-sm font-medium ring-1', p === period ? 'bg-brand-600 text-white ring-brand-600' : 'ring-stone-300 hover:bg-stone-50 dark:ring-stone-700 dark:hover:bg-stone-800')}>{PERIODS[p]}</Link>
        ))}
      </nav>

      <section aria-label="Resumo do período" data-testid="resumo-relatorio" className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Vendas" value={formatCents(r.revenueCents)} hint={`${r.orders} ${r.orders === 1 ? 'pedido' : 'pedidos'}`} />
        <Stat label="Ticket médio" value={formatCents(r.averageCents)} hint="valor médio por pedido" />
        <Stat label="Taxas de entrega recebidas" value={formatCents(r.deliveryFeesCents)} hint={online ? `${delivery} de ${online} pedidos online foram entrega` : undefined} />
        <Stat label="Cancelados" value={r.canceled} hint={r.canceled ? 'veja os motivos em Pedidos' : 'nenhum no período'} />
      </section>

      {r.orders > 0 && managementAiEnabled() && hasFeature(access.entitlements, 'ia') && <InsightCard key={period} period={period} />}

      {r.orders === 0 ? (
        <EmptyState title={`Nenhuma venda em “${PERIODS[period]}”.`}>Escolha outro período acima. As vendas aparecem aqui assim que os pedidos forem feitos.</EmptyState>
      ) : (
        <>
          {(peak.orders > 0 || best) && (
            <p className="mb-6 flex gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-950 ring-1 ring-amber-200 dark:bg-amber-950/30 dark:text-amber-200 dark:ring-amber-900">
              <Lightbulb className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>Horário de mais movimento: <b>{peak.hour}h às {peak.hour + 1}h</b>. {days.length > 1 && best.revenueCents > 0 && <>Melhor dia: <b>{shortDay(best.day)}</b> ({formatCents(best.revenueCents)}). </>}Reforce a equipe nesse horário e programe as promoções para os dias mais fracos.</span>
            </p>
          )}
          <div className="grid gap-6 lg:grid-cols-2">
            {days.length > 1 && (
              <Card className="lg:col-span-2">
                <h2 className="text-lg font-semibold">Vendas por dia</h2>
                <Bars testId="grafico-dias" label="Vendas por dia" data={days.map(d => ({ key: d.day, short: shortDay(d.day), value: d.revenueCents, tip: `${shortDay(d.day)}: ${formatCents(d.revenueCents)} em ${d.orders} ${d.orders === 1 ? 'pedido' : 'pedidos'}` }))} />
                <details className="mt-3 text-sm"><summary className="cursor-pointer font-medium">Ver em tabela</summary>
                  <table className="mt-2 w-full"><thead><tr className="text-left text-stone-500"><th className="py-1 font-medium">Dia</th><th className="font-medium">Pedidos</th><th className="text-right font-medium">Vendas</th></tr></thead>
                    <tbody className="divide-y divide-stone-200 dark:divide-stone-800">{days.map(d => <tr key={d.day}><td className="py-1">{shortDay(d.day)}</td><td>{d.orders}</td><td className="text-right tabular-nums">{formatCents(d.revenueCents)}</td></tr>)}</tbody></table>
                </details>
              </Card>
            )}
            <Card>
              <h2 className="text-lg font-semibold">Movimento por horário</h2>
              <p className="text-sm text-stone-600 dark:text-stone-400">Quantidade de pedidos em cada hora do dia.</p>
              <Bars testId="grafico-horas" label="Pedidos por hora" data={hours.map(h => ({ key: String(h.hour), short: `${h.hour}h`, value: h.orders, tip: `${h.hour}h: ${h.orders} ${h.orders === 1 ? 'pedido' : 'pedidos'}` }))} />
            </Card>
            <Card>
              <h2 className="text-lg font-semibold">Produtos mais vendidos</h2>
              <ol data-testid="mais-vendidos-relatorio" className="mt-2 divide-y divide-stone-200 dark:divide-stone-800">
                {r.topProducts.map((p, i) => (
                  <li key={p.name} className="flex items-baseline justify-between gap-3 py-2 text-sm">
                    <span><span className="mr-2 tabular-nums text-stone-500">{i + 1}.</span><span className="font-medium">{p.name}</span></span>
                    <span className="shrink-0 tabular-nums text-stone-700 dark:text-stone-300">{p.quantity} un · {formatCents(p.revenueCents)}</span>
                  </li>
                ))}
              </ol>
            </Card>
            <Card>
              <h2 className="text-lg font-semibold">Por onde vendeu</h2>
              <ul className="mt-2">{r.byChannel.map(c => <ShareRow key={c.channel} name={CHANNEL_LABEL[c.channel]} value={c.revenueCents} total={r.revenueCents} right={`${c.orders} · ${formatCents(c.revenueCents)}`} />)}</ul>
            </Card>
            <Card>
              <h2 className="text-lg font-semibold">Formas de pagamento</h2>
              <ul className="mt-2">{r.byPayment.map(p => <ShareRow key={p.method} name={PAYMENT_LABEL[p.method]} value={p.revenueCents} total={r.revenueCents} right={`${p.orders} · ${formatCents(p.revenueCents)}`} />)}</ul>
            </Card>
          </div>
        </>
      )}
    </>
  );
}
