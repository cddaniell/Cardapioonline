import { formatDay } from '@/lib/billing';
import { formatCents } from '@/lib/money';
import { MONTHLY_PAYMENT_LABEL, type MonthlyPaymentStatus } from '@/lib/monthly-payment';

export function MonthlyPayments({ payments }: {
  payments: { provider_payment_id: string; due_date: string; amount_cents: number; status: MonthlyPaymentStatus; checked_at: Date }[];
}) {
  if (!payments.length) return <p className="mt-3 text-sm text-stone-600 dark:text-stone-400">Nenhuma parcela conferida no Asaas.</p>;
  return (
    <dl className="mt-3 divide-y divide-stone-200 text-sm dark:divide-stone-700">
      {payments.map(payment => (
        <div key={payment.provider_payment_id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
          <dt>Vencimento em {formatDay(payment.due_date)}</dt>
          <dd>{formatCents(payment.amount_cents)} · {MONTHLY_PAYMENT_LABEL[payment.status]}</dd>
        </div>
      ))}
    </dl>
  );
}
