import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { ArrowLeft } from 'lucide-react';
import { Card, EmptyState, PageHeader } from '@/components/ui/card';
import { FeeTable, InvoiceTable, MonthPicker } from '@/components/billing/statement';
import { requirePlatformAdmin } from '@/server/auth/next';
import { withPlatform } from '@/server/db';
import { tenantBilling } from '@/server/billing/service';
import { describeProfile } from '@/server/billing/commission';
import * as fees from '@/server/billing/fees';
import { formatCents } from '@/lib/money';
import { monthLabel, monthOf, PLATFORM_TZ } from '@/lib/billing';
import { MarkPaidForm, RefundForm } from '../forms';

export const metadata: Metadata = { title: 'Extrato do estabelecimento' };
export const dynamic = 'force-dynamic';

export default async function TenantStatement({ params, searchParams }: { params: Promise<{ tenantId: string }>; searchParams: Promise<{ mes?: string }> }) {
  const admin = await requirePlatformAdmin(['superadmin', 'suporte']);
  const id = z.uuid().safeParse((await params).tenantId);
  if (!id.success) notFound();
  const tenantId = id.data;
  const current = monthOf(new Date(), PLATFORM_TZ);
  const data = await withPlatform(async tx => {
    const [t] = await tx`SELECT name FROM tenants WHERE id = ${tenantId}`;
    if (!t) return null;
    return { name: t.name as string, billing: await tenantBilling(tx, tenantId), months: await fees.feeMonths(tx, tenantId), invoices: await fees.listTenantInvoices(tx, tenantId), credit: await fees.pendingCredit(tx, tenantId) };
  });
  if (!data) notFound();
  const options = [...new Set([current, ...data.months])].sort().reverse();
  const asked = (await searchParams).mes;
  const month = asked && options.includes(asked) ? asked : options.find(m => data.months.includes(m)) ?? current;
  const lines = await withPlatform(tx => fees.monthFees(tx, tenantId, month));
  const sum = fees.summarize(lines);
  const superadmin = admin.platformRole === 'superadmin';

  return (
    <>
      <a href="/admin/faturas" className="mb-3 inline-flex h-10 items-center gap-1 text-sm font-medium text-brand-700 hover:underline dark:text-brand-100"><ArrowLeft className="size-4" aria-hidden />Faturas</a>
      <PageHeader title={data.name} description={data.billing.profile ? `${describeProfile(data.billing.profile)}${data.billing.status === 'cortesia' ? ' · isento (cortesia)' : ''}` : 'Sem perfil de taxa'} />
      {data.credit > 0 && <p className="mb-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800">Crédito pendente: {formatCents(data.credit)} (desconta na próxima fatura).</p>}
      <Card className="space-y-4">
        <h2 className="text-lg font-semibold">Extrato de {monthLabel(month)}</h2>
        {options.length > 1 && <MonthPicker months={options} current={month} base={`/admin/faturas/${tenantId}`} />}
        <p className="text-sm">{sum.orders} pedido(s) · vendas com taxa {formatCents(sum.baseCents)} · taxas {formatCents(sum.feesCents)}{sum.creditsCents ? ` · estornos ${formatCents(sum.creditsCents)}` : ''}</p>
        {lines.length === 0 ? <EmptyState title="Nenhum pedido concluído neste mês." />
          : <FeeTable lines={lines} action={superadmin ? l => l.feeCents > 0 && !l.credit ? <RefundForm feeId={l.id} orderNumber={l.orderNumber} /> : null : undefined} />}
      </Card>
      <Card className="mt-6">
        <h2 className="mb-3 text-lg font-semibold">Faturas</h2>
        {data.invoices.length === 0 ? <p className="text-sm">Nenhuma fatura.</p>
          : <InvoiceTable invoices={data.invoices} href={i => `/admin/faturas/${tenantId}?mes=${i.month}`} action={superadmin ? i => i.status === 'a_pagar' ? <MarkPaidForm invoiceId={i.id} /> : null : undefined} />}
      </Card>
    </>
  );
}
