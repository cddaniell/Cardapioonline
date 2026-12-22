import { MonthlyPayments } from '@/components/billing/monthly-payments';
import { currentMonthly, listMonthlyPayments } from '@/server/billing/monthly-asaas';
import { monthlyPlan } from '@/lib/monthly-pricing';
import { monthlyBillingActive } from '@/server/billing/policy';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Badge, Card, EmptyState, PageHeader } from '@/components/ui/card';
import { FeeExamples } from '@/components/fee-examples';
import { FeeTable, InvoiceBadge, InvoiceTable, MonthPicker } from '@/components/billing/statement';
import { requireTenant } from '@/server/auth/next';
import { can } from '@/server/authz/access';
import { withTenant } from '@/server/db';
import { tenantBilling } from '@/server/billing/service';
import { describeProfile, feeApplies } from '@/server/billing/commission';
import * as fees from '@/server/billing/fees';
import { formatCents } from '@/lib/money';
import { DUE_DAYS, formatDay, monthLabel, monthOf, PLATFORM_TZ } from '@/lib/billing';

export const metadata: Metadata = { title: 'Taxas e cobrança' };
export const dynamic = 'force-dynamic';

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const { access } = await requireTenant();
  if (!can(access, 'assinatura.gerenciar')) redirect('/dashboard');
  const current = monthOf(new Date(), PLATFORM_TZ);
  const { billing, months, invoices, credit, subscription, payments } = await withTenant(access.tenantId, async tx => {
    const subscription = await currentMonthly(tx, access.tenantId);
    return {
      billing: await tenantBilling(tx, access.tenantId),
      months: await fees.feeMonths(tx, access.tenantId),
      invoices: await fees.listTenantInvoices(tx, access.tenantId),
      credit: await fees.pendingCredit(tx, access.tenantId),
      subscription, payments: subscription ? await listMonthlyPayments(tx, subscription.id) : [],
    };
  });
  const options = [...new Set([current, ...months])].sort().reverse();
  const asked = (await searchParams).mes;
  const month = asked && options.includes(asked) ? asked : current;
  const lines = await withTenant(access.tenantId, tx => fees.monthFees(tx, access.tenantId, month));
  const sum = fees.summarize(lines);
  const invoice = invoices.find(i => i.month === month);
  const monthly = monthlyBillingActive();
  const charging = feeApplies(billing.status, billing.trialEndsAt);

  return (
    <>
      <PageHeader title="Taxas e cobrança" description={monthly ? "Histórico de taxas e faturas anteriores à transição." : "A plataforma cobra um percentual sobre os pedidos online concluídos."} />
      {subscription && <Card className="mb-6">
        <h2 className="font-semibold">Mensalidade</h2>
        <p className="mt-2 text-sm">{monthlyPlan(subscription.plan_code)?.name} · {formatCents(subscription.price_cents)} / mês · {subscription.status}</p>
        <MonthlyPayments payments={payments} />
      </Card>}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-semibold">{monthly ? "Comissão histórica" : "Sua taxa"}</h2>
            {access.entitlements.restricted ? <Badge tone="danger">Taxas em atraso</Badge>
              : !charging ? <Badge tone="success">{billing.status === 'cortesia' ? 'Isento (cortesia)' : 'Período de teste sem taxa'}</Badge>
              : <Badge tone="success">Em dia</Badge>}
          </div>
          {billing.profile ? <p className="mt-2 text-lg">{describeProfile(billing.profile)}.</p>
            : <p className="mt-2 text-sm text-stone-600">A plataforma ainda não definiu a taxa. Nenhum valor será cobrado até lá.</p>}
          <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-stone-600 dark:text-stone-400">
            <li>A taxa é calculada quando o pedido é <strong>concluído</strong> e não muda depois.</li>
            <li>Pedidos cancelados, de balcão e de mesa não pagam taxa.</li>
            <li>A fatura do mês é fechada no início do mês seguinte, com {DUE_DAYS} dias para pagar.</li>
          </ul>
          {credit > 0 && <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" data-testid="credito">Você tem {formatCents(credit)} de crédito, que será descontado da próxima fatura.</p>}
        </Card>
        {billing.profile && (
          <Card>
            <h2 className="mb-2 font-semibold">Exemplos</h2>
            <FeeExamples profile={billing.profile} />
            {billing.profile.mode === 'faixas' && <p className="mt-2 text-xs text-stone-500">Exemplos considerando o início do mês. A taxa muda conforme o faturamento acumulado.</p>}
          </Card>
        )}
      </div>

      <Card className="mt-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Extrato de {monthLabel(month)}</h2>
          {invoice && <InvoiceBadge inv={invoice} />}
        </div>
        {options.length > 1 && <MonthPicker months={options} current={month} base="/dashboard/cobranca" />}
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4" data-testid="resumo-taxas">
          <div><dt className="text-sm text-stone-600 dark:text-stone-400">Pedidos concluídos</dt><dd className="text-2xl font-semibold tabular-nums">{sum.orders}</dd></div>
          <div><dt className="text-sm text-stone-600 dark:text-stone-400">Vendas com taxa</dt><dd className="text-2xl font-semibold tabular-nums">{formatCents(sum.baseCents)}</dd></div>
          <div><dt className="text-sm text-stone-600 dark:text-stone-400">Taxas</dt><dd className="text-2xl font-semibold tabular-nums">{formatCents(sum.feesCents)}</dd></div>
          <div><dt className="text-sm text-stone-600 dark:text-stone-400">{invoice ? 'Fatura' : 'Situação'}</dt>
            <dd className="text-lg font-semibold">{invoice ? `${formatCents(invoice.totalCents)}${invoice.status === 'a_pagar' ? ` até ${formatDay(invoice.dueDate)}` : ''}` : month === current ? 'Mês em andamento' : 'A fechar'}</dd></div>
        </dl>
        {lines.length === 0 ? <EmptyState title="Nenhum pedido concluído neste mês." /> : <FeeTable lines={lines} />}
      </Card>

      <Card className="mt-6">
        <h2 className="mb-3 text-lg font-semibold">Faturas</h2>
        {invoices.length === 0 ? <p className="text-sm text-stone-600 dark:text-stone-400">Nenhuma fatura ainda. A primeira é fechada no início do mês seguinte ao primeiro pedido concluído.</p>
          : <InvoiceTable invoices={invoices} href={i => `/dashboard/cobranca?mes=${i.month}`} />}
        <p className="mt-3 text-sm text-stone-600 dark:text-stone-400">O pagamento online (Pix) ainda não está disponível. Até lá, combine o pagamento com o suporte.</p>
      </Card>
    </>
  );
}
