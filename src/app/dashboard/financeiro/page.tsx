import type { Metadata } from 'next';
import Link from 'next/link';
import { Info, TriangleAlert } from 'lucide-react';
import { Badge, Card, EmptyState, PageHeader, Stat } from '@/components/ui/card';
import { requireTenant } from '@/server/auth/next';
import { can } from '@/server/authz/access';
import { hasFeature } from '@/server/authz/entitlements';
import { withTenant } from '@/server/db';
import { storeForOrders } from '@/server/orders/admin';
import { CHANNEL_LABEL, isPeriod, PERIODS, periodBounds, type Period } from '@/server/reports/service';
import { financeSummary, listExpenses } from '@/server/finance/service';
import { EXPENSE_CATEGORIES } from '@/lib/finance-validation';
import { formatCents } from '@/lib/money';
import { PAYMENT_LABEL } from '@/lib/order-status';
import { cn } from '@/lib/cn';
import { ShareRow } from '../relatorios/bars';
import { ExpenseActions, NewExpense } from './ui';

export const metadata: Metadata = { title: 'Financeiro' };
export const dynamic = 'force-dynamic';

const br = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

export default async function FinancePage({ searchParams }: { searchParams: Promise<{ periodo?: string }> }) {
  const { access } = await requireTenant();
  if (!can(access, 'financeiro.visualizar')) {
    return <><PageHeader title="Financeiro" /><EmptyState title="Seu papel não permite ver o financeiro.">Peça acesso ao responsável pelo estabelecimento.</EmptyState></>;
  }
  if (!hasFeature(access.entitlements, 'financeiro')) {
    return <><PageHeader title="Financeiro" /><EmptyState title="O financeiro não está liberado para o seu estabelecimento.">Fale com o suporte para liberar.</EmptyState></>;
  }
  const sp = await searchParams;
  const period: Period = isPeriod(sp.periodo) ? sp.periodo : 'mes';
  const now = new Date();
  const { f, expenses } = await withTenant(access.tenantId, async tx => {
    const store = await storeForOrders(tx);
    const { start, end } = periodBounds(period, now, store.timezone);
    const f = await financeSummary(tx, store.id, store.timezone, start, end, now);
    return { f, expenses: await listExpenses(tx, store.id, f.from, f.to) };
  });
  const manage = can(access, 'financeiro.gerenciar');
  const s = f.sales;
  const open = expenses.filter(e => !e.paid_on);
  const paid = expenses.filter(e => e.paid_on);

  return (
    <>
      <PageHeader title="Financeiro" description="Quanto entrou, quanto saiu e o que falta pagar. Valores do período escolhido." />
      <nav aria-label="Período" className="mb-6 flex flex-wrap gap-2">
        {(Object.keys(PERIODS) as Period[]).map(p => (
          <Link key={p} href={`/dashboard/financeiro?periodo=${p}`} aria-current={p === period ? 'page' : undefined}
            className={cn('inline-flex h-10 items-center rounded-full px-4 text-sm font-medium ring-1', p === period ? 'bg-brand-600 text-white ring-brand-600' : 'ring-stone-300 hover:bg-stone-50 dark:ring-stone-700 dark:hover:bg-stone-800')}>{PERIODS[p]}</Link>
        ))}
      </nav>

      {f.overdueCount > 0 && (
        <p role="alert" data-testid="aviso-atrasadas" className="mb-4 flex gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-900 ring-1 ring-red-200 dark:bg-red-950/40 dark:text-red-200 dark:ring-red-900">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />{f.overdueCount === 1 ? '1 conta vencida' : `${f.overdueCount} contas vencidas`} somando {formatCents(f.overdueCents)}. Pague ou atualize a data para não perder o controle.
        </p>
      )}
      {f.dueThisWeek > 0 && (
        <p className="mb-4 flex gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-950 ring-1 ring-amber-200 dark:bg-amber-950/30 dark:text-amber-200 dark:ring-amber-900">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />{f.dueThisWeek === 1 ? '1 conta vence' : `${f.dueThisWeek} contas vencem`} nos próximos 7 dias.
        </p>
      )}

      <section aria-label="Resultado" data-testid="resultado-financeiro" className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Entrou (vendas)" value={formatCents(s.revenueCents)} hint={`${s.orders} ${s.orders === 1 ? 'pedido' : 'pedidos'}`} />
        {s.platformFeesCents > 0 && <Stat label="Taxas da plataforma (modelo antigo)" value={formatCents(s.platformFeesCents)} hint="pedidos de antes da mensalidade fixa" />}
        <Stat label="Despesas pagas" value={formatCents(f.expensesPaidCents)} hint={f.upcomingCents ? `${formatCents(f.upcomingCents)} ainda a pagar` : undefined} />
        <Card className={f.resultCents >= 0 ? 'ring-1 ring-emerald-200' : 'ring-1 ring-red-200'}>
          <p className="text-sm text-stone-600 dark:text-stone-400">Sobrou no período</p>
          <p className={cn('mt-1 text-2xl font-semibold tabular-nums', f.resultCents >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400')}>{formatCents(f.resultCents)}</p>
          <p className="mt-1 text-xs text-stone-500">vendas − taxas − despesas pagas</p>
        </Card>
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-semibold">Despesas e contas a pagar</h2>
              {manage && <NewExpense today={f.today} />}
            </div>
            {expenses.length === 0 ? (
              <p className="mt-3 text-sm text-stone-600 dark:text-stone-400">Nenhuma despesa neste período. Lance as compras de insumos, aluguel, luz e salários para saber quanto realmente sobra.</p>
            ) : (
              <>
                {open.length > 0 && <h3 className="mt-4 text-sm font-semibold text-stone-500">A pagar</h3>}
                <ul data-testid="despesas-abertas" className="divide-y divide-stone-200 dark:divide-stone-800">
                  {open.map(e => {
                    const late = e.due_date < f.today;
                    return (
                      <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                        <div className="min-w-0">
                          <p className="flex flex-wrap items-center gap-2 font-medium">{e.description}{late ? <Badge tone="danger">Vencida</Badge> : <Badge tone="warning">A pagar</Badge>}</p>
                          <p className="text-sm text-stone-600 dark:text-stone-400">{formatCents(e.amount_cents)} · {EXPENSE_CATEGORIES[e.category]} · vence {br(e.due_date)}</p>
                        </div>
                        {manage && <ExpenseActions e={e} today={f.today} />}
                      </li>
                    );
                  })}
                </ul>
                {paid.length > 0 && <h3 className="mt-4 text-sm font-semibold text-stone-500">Pagas</h3>}
                <ul data-testid="despesas-pagas" className="divide-y divide-stone-200 dark:divide-stone-800">
                  {paid.map(e => (
                    <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-2 font-medium">{e.description}<Badge tone="success">Paga</Badge></p>
                        <p className="text-sm text-stone-600 dark:text-stone-400">{formatCents(e.amount_cents)} · {EXPENSE_CATEGORIES[e.category]} · paga em {br(e.paid_on!)}</p>
                      </div>
                      {manage && <ExpenseActions e={e} today={f.today} />}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Card>
        </div>
        <div className="space-y-6">
          <Card>
            <h2 className="text-lg font-semibold">Como entrou</h2>
            {s.byPayment.length === 0 ? <p className="mt-2 text-sm text-stone-600">Sem vendas no período.</p> : (
              <ul className="mt-2">{s.byPayment.map(p => <ShareRow key={p.method} name={PAYMENT_LABEL[p.method]} value={p.revenueCents} total={s.revenueCents} right={formatCents(p.revenueCents)} />)}</ul>
            )}
            {s.byChannel.length > 0 && <ul className="mt-3 border-t border-stone-200 pt-2 dark:border-stone-800">{s.byChannel.map(c => <ShareRow key={c.channel} name={CHANNEL_LABEL[c.channel]} value={c.revenueCents} total={s.revenueCents} right={formatCents(c.revenueCents)} />)}</ul>}
          </Card>
          {f.byCategory.length > 0 && (
            <Card>
              <h2 className="text-lg font-semibold">Para onde foi</h2>
              <ul className="mt-2">{f.byCategory.map(c => <ShareRow key={c.category} name={EXPENSE_CATEGORIES[c.category]} value={c.totalCents} total={f.expensesPaidCents} right={formatCents(c.totalCents)} />)}</ul>
            </Card>
          )}
          <p className="flex gap-2 text-sm text-stone-600 dark:text-stone-400"><Info className="mt-0.5 size-4 shrink-0" aria-hidden />As vendas contam pelo dia do pedido; as despesas, pelo dia em que foram pagas. Taxas da maquininha e do banco não entram aqui.</p>
        </div>
      </div>
    </>
  );
}
