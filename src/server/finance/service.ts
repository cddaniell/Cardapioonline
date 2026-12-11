import type { Tx } from '@/server/db';
import { audit } from '@/server/audit';
import { AppError } from '@/server/errors';
import { localDate } from '@/lib/hours';
import type { ExpenseCategory, ExpenseInput } from '@/lib/finance-validation';
import { salesReport } from '@/server/reports/service';

export interface FinanceActor { tenantId: string; userId: string; ip: string | null }
export interface ExpenseRow { id: string; description: string; category: ExpenseCategory; amount_cents: number; due_date: string; paid_on: string | null }
const MAX_PER_MONTH = 500;

/** Todas as contas em aberto (a pagar) e as pagas no período. Datas no formato AAAA-MM-DD. */
export async function listExpenses(tx: Tx, storeId: string, from: string, to: string) {
  return tx<ExpenseRow[]>`
    SELECT id, description, category, amount_cents, to_char(due_date, 'YYYY-MM-DD') AS due_date, to_char(paid_on, 'YYYY-MM-DD') AS paid_on
    FROM expenses
    WHERE store_id = ${storeId} AND archived_at IS NULL
      AND (paid_on IS NULL OR (paid_on >= ${from} AND paid_on < ${to}))
    ORDER BY (paid_on IS NULL) DESC, coalesce(paid_on, due_date), created_at
    LIMIT 300`;
}

export async function saveExpense(tx: Tx, who: FinanceActor, storeId: string, e: ExpenseInput) {
  if (e.id) {
    const r = await tx`UPDATE expenses SET description = ${e.description}, category = ${e.category}, amount_cents = ${e.amountCents},
        due_date = ${e.dueDate}, paid_on = ${e.paidOn}
      WHERE id = ${e.id} AND store_id = ${storeId} AND archived_at IS NULL RETURNING id`;
    if (!r.length) throw new AppError('nao_encontrado', 'Despesa não encontrada.');
  } else {
    const [{ n }] = await tx`SELECT count(*)::int AS n FROM expenses WHERE store_id = ${storeId} AND created_at > now() - interval '31 days'`;
    if (n >= MAX_PER_MONTH) throw new AppError('invalido', `Limite de ${MAX_PER_MONTH} despesas por mês atingido.`);
    const [r] = await tx`INSERT INTO expenses (tenant_id, store_id, description, category, amount_cents, due_date, paid_on, created_by)
      VALUES (${who.tenantId}, ${storeId}, ${e.description}, ${e.category}, ${e.amountCents}, ${e.dueDate}, ${e.paidOn}, ${who.userId}) RETURNING id`;
    e = { ...e, id: r.id as string };
  }
  await audit(tx, { tenantId: who.tenantId, actorUserId: who.userId, action: 'financeiro.despesa_salva', targetType: 'expense', targetId: e.id, metadata: { categoria: e.category, valor: e.amountCents, paga: !!e.paidOn }, ip: who.ip });
  return e.id!;
}

export async function setExpensePaid(tx: Tx, who: FinanceActor, storeId: string, id: string, paidOn: string | null) {
  const r = await tx`UPDATE expenses SET paid_on = ${paidOn} WHERE id = ${id} AND store_id = ${storeId} AND archived_at IS NULL RETURNING amount_cents`;
  if (!r.length) throw new AppError('nao_encontrado', 'Despesa não encontrada.');
  await audit(tx, { tenantId: who.tenantId, actorUserId: who.userId, action: paidOn ? 'financeiro.despesa_paga' : 'financeiro.despesa_reaberta', targetType: 'expense', targetId: id, metadata: { valor: r[0].amount_cents }, ip: who.ip });
}

export async function archiveExpense(tx: Tx, who: FinanceActor, storeId: string, id: string) {
  const r = await tx`UPDATE expenses SET archived_at = now() WHERE id = ${id} AND store_id = ${storeId} AND archived_at IS NULL RETURNING amount_cents`;
  if (!r.length) throw new AppError('nao_encontrado', 'Despesa não encontrada.');
  await audit(tx, { tenantId: who.tenantId, actorUserId: who.userId, action: 'financeiro.despesa_apagada', targetType: 'expense', targetId: id, metadata: { valor: r[0].amount_cents }, ip: who.ip });
}

/**
 * Resultado do período (regime de caixa simples): vendas − taxas da plataforma − despesas pagas no período.
 * Taxas de pagamento do banco/maquininha não entram (a loja não informa).
 */
export async function financeSummary(tx: Tx, storeId: string, tz: string, start: Date, end: Date, now: Date) {
  const from = localDate(start, tz), to = localDate(end, tz), today = localDate(now, tz);
  const sales = await salesReport(tx, storeId, tz, start, end);
  const [e] = await tx`
    SELECT coalesce(sum(amount_cents) FILTER (WHERE paid_on >= ${from} AND paid_on < ${to}), 0)::bigint AS paid,
           coalesce(sum(amount_cents) FILTER (WHERE paid_on IS NULL AND due_date >= ${today}), 0)::bigint AS upcoming,
           coalesce(sum(amount_cents) FILTER (WHERE paid_on IS NULL AND due_date < ${today}), 0)::bigint AS overdue,
           count(*) FILTER (WHERE paid_on IS NULL AND due_date < ${today})::int AS overdue_count,
           count(*) FILTER (WHERE paid_on IS NULL AND due_date >= ${today} AND due_date < (${today}::date + 7))::int AS week_count
    FROM expenses WHERE store_id = ${storeId} AND archived_at IS NULL`;
  const byCategory = await tx<{ category: ExpenseCategory; total: string }[]>`
    SELECT category, sum(amount_cents)::bigint AS total FROM expenses
    WHERE store_id = ${storeId} AND archived_at IS NULL AND paid_on >= ${from} AND paid_on < ${to}
    GROUP BY 1 ORDER BY 2 DESC`;
  const paid = Number(e.paid);
  return {
    sales, from, to, today,
    expensesPaidCents: paid, upcomingCents: Number(e.upcoming), overdueCents: Number(e.overdue),
    overdueCount: e.overdue_count as number, dueThisWeek: e.week_count as number,
    resultCents: sales.revenueCents - sales.platformFeesCents - paid,
    byCategory: byCategory.map(c => ({ category: c.category, totalCents: Number(c.total) })),
  };
}
