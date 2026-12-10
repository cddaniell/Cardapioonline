import type { Metadata } from 'next';
import Link from 'next/link';
import { Card, EmptyState, PageHeader, Stat } from '@/components/ui/card';
import { InvoiceTable } from '@/components/billing/statement';
import { requirePlatformAdmin } from '@/server/auth/next';
import { withPlatform } from '@/server/db';
import * as fees from '@/server/billing/fees';
import { formatCents } from '@/lib/money';
import { canCloseMonth, monthLabel, previousMonth } from '@/lib/billing';
import { cn } from '@/lib/cn';
import { CloseMonthForm, MarkPaidForm } from './forms';

export const metadata: Metadata = { title: 'Faturas de taxas' };
export const dynamic = 'force-dynamic';

export default async function InvoicesPage({ searchParams }: { searchParams: Promise<{ ver?: string }> }) {
  const admin = await requirePlatformAdmin(['superadmin', 'suporte']);
  const ver = (await searchParams).ver;
  const view = ver === 'pagas' || ver === 'todas' ? ver : 'abertas';
  const now = new Date();
  const { metrics, invoices, alerts } = await withPlatform(async tx => ({
    metrics: await fees.billingMetrics(tx, now), invoices: await fees.listInvoices(tx, view), alerts: await fees.feeAlerts(tx),
  }));
  // Últimos 12 meses que já podem ser fechados, do mais recente para o mais antigo.
  const months: string[] = [];
  for (let m = previousMonth(now); months.length < 12; m = previousMonth(new Date(`${m}T15:00:00Z`))) if (canCloseMonth(m, now)) months.push(m);
  const superadmin = admin.platformRole === 'superadmin';
  const tab = (v: string) => cn('inline-flex h-10 items-center rounded-lg px-4 text-sm font-medium', view === v ? 'bg-stone-900 text-white dark:bg-white dark:text-stone-900' : 'ring-1 ring-stone-300 dark:ring-stone-700');

  return (
    <>
      <PageHeader title="Faturas de taxas" description="Taxa de cada pedido online concluído, fechada por mês. Sem cobrança automática: o pagamento é registrado aqui." />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Taxas do mês corrente" value={formatCents(metrics.monthFeesCents)} hint={`${metrics.monthOrders} pedidos com taxa`} />
        <Stat label="Em aberto" value={formatCents(metrics.openCents)} />
        <Stat label="Vencidas" value={formatCents(metrics.overdueCents)} hint={`${metrics.overdueCount} fatura(s)`} />
        <Stat label="Alertas de taxa" value={alerts.length} hint="ver abaixo" />
      </div>

      {superadmin && (
        <Card className="mt-6">
          <h2 className="font-semibold">Fechar mês</h2>
          <p className="mb-3 mt-1 text-sm text-stone-600 dark:text-stone-400">Gera uma fatura por estabelecimento com taxa ou estorno pendente. Pode ser feito de novo sem duplicar. O mês só pode ser fechado a partir do dia 2 do mês seguinte.</p>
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
          : <InvoiceTable invoices={invoices} href={i => `/admin/faturas/${i.tenantId}?mes=${i.month}`} action={superadmin ? i => i.status === 'a_pagar' ? <MarkPaidForm invoiceId={i.id} /> : null : undefined} />}
      </Card>

      <Card className="mt-6">
        <h2 className="font-semibold">Alertas de possível fuga de taxa</h2>
        <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">A taxa só nasce quando o pedido é concluído. Pedidos abertos há mais de 24 horas e muitos cancelamentos (30% ou mais em 30 dias, com pelo menos 5 pedidos) merecem uma conversa. Nada é cobrado automaticamente.</p>
        {alerts.length === 0 ? <p className="mt-3 text-sm">Nenhum alerta.</p> : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[30rem] text-left text-sm" data-testid="alertas">
              <thead className="border-b border-stone-200 text-xs uppercase text-stone-500 dark:border-stone-800"><tr><th className="py-2 pr-3">Estabelecimento</th><th className="py-2 pr-3 text-right">Abertos há +24 h</th><th className="py-2 pr-3 text-right">Pedidos (30 dias)</th><th className="py-2 text-right">Cancelados (30 dias)</th></tr></thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                {alerts.map(a => (
                  <tr key={`${a.tenantId}-${a.slug}`}>
                    <td className="py-2 pr-3"><a href={`/admin/faturas/${a.tenantId}`} className="font-medium text-brand-700 underline dark:text-brand-100">{a.tenantName}</a><span className="block text-xs text-stone-500">/loja/{a.slug}</span></td>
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
