import { Badge } from '@/components/ui/card';
import { formatCents } from '@/lib/money';
import { EXEMPT_LABEL, formatDay, INVOICE_STATUS, monthLabel } from '@/lib/billing';
import { formatTime } from '@/lib/hours';
import type { FeeLine, InvoiceRow } from '@/server/billing/fees';

const when = (d: Date) => `${d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit' })} ${formatTime(d, 'America/Sao_Paulo')}`;
const pct = (bps: number) => `${(bps / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;

export function InvoiceBadge({ inv }: { inv: Pick<InvoiceRow, 'status' | 'overdue'> }) {
  if (inv.overdue) return <Badge tone="danger">Vencida</Badge>;
  return <Badge tone={inv.status === 'paga' ? 'success' : inv.status === 'zerada' ? 'neutral' : 'warning'}>{INVOICE_STATUS[inv.status]}</Badge>;
}

/** Extrato por pedido de um mês. `action` permite pôr o botão de estorno no admin. */
export function FeeTable({ lines, action }: { lines: FeeLine[]; action?: (l: FeeLine) => React.ReactNode }) {
  const note = (l: FeeLine) => (
    <>
      {l.exemptReason ? EXEMPT_LABEL[l.exemptReason] : l.mode === 'fixo' && l.rateBps != null ? pct(l.rateBps) : 'por faixa'}
      {l.retainedCents > 0 && <span className="block font-medium text-emerald-700 dark:text-emerald-400" data-testid="taxa-retida">Já paga no Pix: {formatCents(l.retainedCents)} (abatida da fatura)</span>}
      {l.credit && <span className="block font-medium text-emerald-700 dark:text-emerald-400">Estornado: {formatCents(l.credit.amountCents)} ({l.credit.reason})</span>}
    </>
  );
  return (
    <div data-testid="extrato">
      {/* Celular: um cartão por pedido */}
      <ul className="divide-y divide-stone-100 sm:hidden dark:divide-stone-800">
        {lines.map(l => (
          <li key={l.id} className="py-3">
            <p className="flex justify-between gap-3 text-base"><span className="font-semibold">Pedido #{l.orderNumber}</span><span className="font-semibold tabular-nums">Taxa {formatCents(l.feeCents)}</span></p>
            <p className="text-sm text-stone-600 dark:text-stone-400">{when(l.createdAt)} · pedido de {formatCents(l.orderTotalCents)}{l.exemptReason ? '' : ` · base ${formatCents(l.baseCents)}`}</p>
            <p className="text-sm text-stone-600 dark:text-stone-400">{note(l)}</p>
            {action && <div className="mt-2">{action(l)}</div>}
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto sm:block">
      <table className="w-full min-w-[34rem] text-left text-sm">
        <thead className="border-b border-stone-200 text-xs uppercase text-stone-500 dark:border-stone-800">
          <tr><th className="py-2 pr-3">Pedido</th><th className="py-2 pr-3">Concluído</th><th className="py-2 pr-3 text-right">Valor do pedido</th><th className="py-2 pr-3 text-right">Base</th><th className="py-2 pr-3 text-right">Taxa</th><th className="py-2">Observação</th>{action && <th className="py-2" />}</tr>
        </thead>
        <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
          {lines.map(l => (
            <tr key={l.id} className="align-top">
              <td className="py-2 pr-3 font-medium">#{l.orderNumber}</td>
              <td className="py-2 pr-3 tabular-nums">{when(l.createdAt)}</td>
              <td className="py-2 pr-3 text-right tabular-nums">{formatCents(l.orderTotalCents)}</td>
              <td className="py-2 pr-3 text-right tabular-nums">{l.exemptReason ? '—' : formatCents(l.baseCents)}</td>
              <td className="py-2 pr-3 text-right font-semibold tabular-nums">{formatCents(l.feeCents)}</td>
              <td className="py-2 text-stone-600 dark:text-stone-400">{note(l)}</td>
              {action && <td className="py-2">{action(l)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </div>
  );
}

export function InvoiceTable({ invoices, href, action }: { invoices: InvoiceRow[]; href?: (i: InvoiceRow) => string; action?: (i: InvoiceRow) => React.ReactNode }) {
  const showTenant = invoices.some(i => i.tenantName);
  const paid = (i: InvoiceRow) => i.paidAt && <span className="block text-xs text-stone-500">em {i.paidAt.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}{i.paymentNote ? ` · ${i.paymentNote}` : ''}</span>;
  return (
    <div data-testid="faturas">
      <ul className="divide-y divide-stone-100 sm:hidden dark:divide-stone-800">
        {invoices.map(i => (
          <li key={i.id} className="space-y-1 py-3" data-testid={`fatura-celular-${i.month}`}>
            {showTenant && <p className="font-semibold">{i.tenantName}</p>}
            <p className="flex items-center justify-between gap-3">
              {href ? <a href={href(i)} className="font-medium text-brand-700 underline dark:text-brand-100">{monthLabel(i.month)}</a> : <span className="font-medium">{monthLabel(i.month)}</span>}
              <InvoiceBadge inv={i} />
            </p>
            <p className="text-lg font-semibold tabular-nums">{formatCents(i.totalCents)} <span className="text-sm font-normal text-stone-600 dark:text-stone-400">{i.status === 'a_pagar' ? `até ${formatDay(i.dueDate)}` : ''}</span></p>
            <p className="text-sm text-stone-600 dark:text-stone-400">{i.ordersCount} pedido(s) · taxas {formatCents(i.feesCents)}{i.creditsCents ? ` · créditos − ${formatCents(i.creditsCents)}` : ''}{i.carryOutCents > 0 ? ` · sobra ${formatCents(i.carryOutCents)} de crédito` : ''}</p>
            {paid(i)}
            {action && <div>{action(i)}</div>}
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto sm:block">
      <table className="w-full min-w-[36rem] text-left text-sm">
        <thead className="border-b border-stone-200 text-xs uppercase text-stone-500 dark:border-stone-800">
          <tr>{showTenant && <th className="py-2 pr-3">Estabelecimento</th>}<th className="py-2 pr-3">Mês</th><th className="py-2 pr-3 text-right">Pedidos</th><th className="py-2 pr-3 text-right">Taxas</th><th className="py-2 pr-3 text-right">Créditos</th><th className="py-2 pr-3 text-right">A pagar</th><th className="py-2 pr-3">Vencimento</th><th className="py-2 pr-3">Situação</th>{action && <th className="py-2" />}</tr>
        </thead>
        <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
          {invoices.map(i => (
            <tr key={i.id} className="align-top" data-testid={`fatura-${i.month}`}>
              {showTenant && <td className="py-2 pr-3 font-medium">{i.tenantName}</td>}
              <td className="py-2 pr-3">{href ? <a href={href(i)} className="text-brand-700 underline dark:text-brand-100">{monthLabel(i.month)}</a> : monthLabel(i.month)}</td>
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

/** Seletor de mês por links (funciona sem JavaScript). */
export function MonthPicker({ months, current, base }: { months: string[]; current: string; base: string }) {
  return (
    <nav aria-label="Mês do extrato" className="flex flex-wrap gap-2">
      {months.map(m => (
        <a key={m} href={`${base}${base.includes('?') ? '&' : '?'}mes=${m}`} aria-current={m === current ? 'page' : undefined}
          className={`inline-flex h-10 items-center rounded-lg px-3 text-sm ${m === current ? 'bg-stone-900 text-white dark:bg-white dark:text-stone-900' : 'ring-1 ring-stone-300 dark:ring-stone-700'}`}>{monthLabel(m)}</a>
      ))}
    </nav>
  );
}
