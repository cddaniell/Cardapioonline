import { Badge } from '@/components/ui/card';
import { formatCents } from '@/lib/money';
import { formatDay, INVOICE_STATUS, monthLabel } from '@/lib/billing';
import { monthlyPlan } from '@/lib/monthly-pricing';
import type { InvoiceRow } from '@/server/billing/invoices';

export function InvoiceBadge({ inv }: { inv: Pick<InvoiceRow, 'status' | 'overdue'> }) {
  if (inv.overdue) return <Badge tone="danger">Vencida</Badge>;
  return <Badge tone={inv.status === 'paga' ? 'success' : inv.status === 'zerada' ? 'neutral' : 'warning'}>{INVOICE_STATUS[inv.status]}</Badge>;
}

/** "Pro · 26 de 31 dias" (faturas antigas, da taxa por pedido: "Taxa por pedido (modelo antigo)"). */
export function invoicePlanLabel(i: Pick<InvoiceRow, 'planCode' | 'billableDays' | 'daysInMonth'>) {
  const plan = monthlyPlan(i.planCode);
  if (!plan) return 'Taxa por pedido (modelo antigo)';
  const partial = i.billableDays != null && i.daysInMonth != null && i.billableDays < i.daysInMonth;
  return `${plan.short}${partial ? ` · ${i.billableDays} de ${i.daysInMonth} dias` : ''}`;
}

/** Faturas da mensalidade. `action` permite pôr o botão de pagamento no admin. */
export function InvoiceTable({ invoices, action }: { invoices: InvoiceRow[]; action?: (i: InvoiceRow) => React.ReactNode }) {
  const showTenant = invoices.some(i => i.tenantName);
  const paid = (i: InvoiceRow) => i.paidAt && <span className="block text-xs text-stone-500">em {i.paidAt.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}{i.paymentNote ? ` · ${i.paymentNote}` : ''}</span>;
  return (
    <div data-testid="faturas">
      <ul className="divide-y divide-stone-100 sm:hidden dark:divide-stone-800">
        {invoices.map(i => (
          <li key={i.id} className="space-y-1 py-3" data-testid={`fatura-celular-${i.month}`}>
            {showTenant && <p className="font-semibold">{i.tenantName}</p>}
            <p className="flex items-center justify-between gap-3"><span className="font-medium">{monthLabel(i.month)}</span><InvoiceBadge inv={i} /></p>
            <p className="text-lg font-semibold tabular-nums">{formatCents(i.totalCents)} <span className="text-sm font-normal text-stone-600 dark:text-stone-400">{i.status === 'a_pagar' ? `até ${formatDay(i.dueDate)}` : ''}</span></p>
            <p className="text-sm text-stone-600 dark:text-stone-400">{invoicePlanLabel(i)} · {i.ordersCount} pedido(s) online{i.creditsCents ? ` · créditos − ${formatCents(i.creditsCents)}` : ''}{i.carryOutCents > 0 ? ` · sobra ${formatCents(i.carryOutCents)} de crédito` : ''}</p>
            {paid(i)}
            {action && <div>{action(i)}</div>}
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto sm:block">
      <table className="w-full min-w-[36rem] text-left text-sm">
        <thead className="border-b border-stone-200 text-xs uppercase text-stone-500 dark:border-stone-800">
          <tr>{showTenant && <th className="py-2 pr-3">Estabelecimento</th>}<th className="py-2 pr-3">Mês</th><th className="py-2 pr-3">Plano</th><th className="py-2 pr-3 text-right">Pedidos online</th><th className="py-2 pr-3 text-right">Mensalidade</th><th className="py-2 pr-3 text-right">Créditos</th><th className="py-2 pr-3 text-right">A pagar</th><th className="py-2 pr-3">Vencimento</th><th className="py-2 pr-3">Situação</th>{action && <th className="py-2" />}</tr>
        </thead>
        <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
          {invoices.map(i => (
            <tr key={i.id} className="align-top" data-testid={`fatura-${i.month}`}>
              {showTenant && <td className="py-2 pr-3 font-medium">{i.tenantName}</td>}
              <td className="py-2 pr-3">{monthLabel(i.month)}</td>
              <td className="py-2 pr-3">{invoicePlanLabel(i)}</td>
              <td className="py-2 pr-3 text-right tabular-nums">{i.ordersCount}</td>
              <td className="py-2 pr-3 text-right tabular-nums">{formatCents(i.feesCents)}</td>
              <td className="py-2 pr-3 text-right tabular-nums">{i.creditsCents ? `− ${formatCents(i.creditsCents)}` : '—'}</td>
              <td className="py-2 pr-3 text-right font-semibold tabular-nums">{formatCents(i.totalCents)}{i.carryOutCents > 0 && <span className="block text-xs font-normal text-emerald-700">sobra {formatCents(i.carryOutCents)} de crédito</span>}</td>
              <td className="py-2 pr-3 tabular-nums">{i.status === 'zerada' ? '—' : formatDay(i.dueDate)}</td>
              <td className="py-2 pr-3"><InvoiceBadge inv={i} />{paid(i)}</td>
              {action && <td className="py-2">{action(i)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </div>
  );
}
