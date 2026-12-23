import type { Metadata } from 'next';
import Link from 'next/link';
import { Card, EmptyState, PageHeader, Stat } from '@/components/ui/card';
import { InvoiceTable } from '@/components/billing/statement';
import { requirePlatformAdmin } from '@/server/auth/next';
import { withPlatform } from '@/server/db';
import { billingMetrics, listInvoices, orderAlerts } from '@/server/billing/invoices';
import { formatCents } from '@/lib/money';
import { canCloseMonth, monthLabel, previousMonth } from '@/lib/billing';
import { cn } from '@/lib/cn';
import { CloseMonthForm, MarkPaidForm } from './forms';

export const metadata: Metadata = { title: 'Mensalidades' };
export const dynamic = 'force-dynamic';

export default async function InvoicesPage({ searchParams }: { searchParams: Promise<{ ver?: string }> }) {
  const admin = await requirePlatformAdmin(['superadmin', 'suporte']);
  const ver = (await searchParams).ver;
  const view = ver === 'pagas' || ver === 'todas' ? ver : 'abertas';
  const now = new Date();
  const { metrics, invoices, alerts } = await withPlatform(async tx => ({
    metrics: await billingMetrics(tx, now), invoices: await listInvoices(tx, view), alerts: await orderAlerts(tx),
  }));
  // Últimos 12 meses que já podem ser fechados, do mais recente para o mais antigo.
  const months: string[] = [];
  for (let m = previousMonth(now); months.length < 12; m = previousMonth(new Date(`${m}T15:00:00Z`))) if (canCloseMonth(m, now)) months.push(m);
  const superadmin = admin.platformRole === 'superadmin';
  const tab = (v: string) => cn('inline-flex h-10 items-center rounded-lg px-4 text-sm font-medium', view === v ? 'bg-stone-900 text-white dark:bg-white dark:text-stone-900' : 'ring-1 ring-stone-300 dark:ring-stone-700');

  return (
    <>
      <PageHeader title="Mensalidades" description="Planos Essencial, Pro e Premium, com 14 dias grátis a partir da assinatura. A fatura de cada mês sai pelo plano da quantidade de pedidos online concluídos. Sem cobrança automática: o pagamento é registrado aqui." />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4" data-testid="numeros-mensalidade">
        <Stat label="Receita mensal prevista" value={formatCents(metrics.mrrCents)} hint={`${metrics.active} loja(s) pagando`} />
        <Stat label="Em teste grátis" value={metrics.trial} hint={`${metrics.pending} aguardando assinatura · ${metrics.courtesy} cortesia`} />
        <Stat label="Em aberto" value={formatCents(metrics.openCents)} />
        <Stat label="Vencidas" value={formatCents(metrics.overdueCents)} hint={`${metrics.overdueCount} fatura(s)`} />
      </div>

      {superadmin && (
        <Card className="mt-6">
          <h2 className="font-semibold">Fechar mês</h2>
          <p className="mb-3 mt-1 text-sm text-stone-600 dark:text-stone-400">Gera uma fatura por estabelecimento assinante: plano pela quantidade de pedidos online concluídos, proporcional aos dias depois do teste grátis (ou até o cancelamento). Pode ser feito de novo sem duplicar. O mês só pode ser fechado a partir do dia 2 do mês seguinte.</p>
          <CloseMonthForm months={months} labels={Object.fromEntries(months.map(m => [m, monthLabel(m)]))} />
        </Card>
      )}

      <nav aria-label="Filtro" className="mb-3 mt-6 flex gap-2">
        <Link href="/admin/faturas" className={tab('abertas')}>Em aberto</Link>
        <Link href="/admin/faturas?ver=pagas" className={tab('pagas')}>Pagas</Link>
        <Link href="/admin/faturas?ver=todas" className={tab('todas')}>Todas</Link>
      </nav>
      <Card>
        {invoices.length === 0 ? <EmptyState title="Nenhuma fatura aqui." />
          : <InvoiceTable invoices={invoices} action={superadmin ? i => i.status === 'a_pagar' ? <MarkPaidForm invoiceId={i.id} /> : null : undefined} />}
      </Card>

      <Card className="mt-6">
        <h2 className="font-semibold">Alertas de pedidos</h2>
        <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">Pedido cancelado não conta para o plano. Pedidos abertos há mais de 24 horas e muitos cancelamentos (30% ou mais em 30 dias, com pelo menos 5 pedidos) merecem uma conversa. Nada é cobrado automaticamente.</p>
        {alerts.length === 0 ? <p className="mt-3 text-sm">Nenhum alerta.</p> : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[30rem] text-left text-sm" data-testid="alertas">
              <thead className="border-b border-stone-200 text-xs uppercase text-stone-500 dark:border-stone-800"><tr><th className="py-2 pr-3">Estabelecimento</th><th className="py-2 pr-3 text-right">Abertos há +24 h</th><th className="py-2 pr-3 text-right">Pedidos (30 dias)</th><th className="py-2 text-right">Cancelados (30 dias)</th></tr></thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                {alerts.map(a => (
                  <tr key={`${a.tenantId}-${a.slug}`}>
                    <td className="py-2 pr-3"><a href={`/admin/estabelecimentos/${a.tenantId}`} className="font-medium text-brand-700 underline dark:text-brand-100">{a.tenantName}</a><span className="block text-xs text-stone-500">/loja/{a.slug}</span></td>
                    <td className={cn('py-2 pr-3 text-right tabular-nums', a.openOver24h > 0 && 'font-semibold text-amber-700')}>{a.openOver24h}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{a.orders30d}</td>
                    <td className="py-2 text-right tabular-nums">{a.canceled30d}{a.orders30d ? ` (${Math.round((a.canceled30d * 100) / a.orders30d)}%)` : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
