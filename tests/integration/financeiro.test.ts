import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { withPlatform, withTenant } from '@/server/db';
import * as pos from '@/server/pos/service';
import * as fin from '@/server/finance/service';
import { periodBounds } from '@/server/reports/service';
import { expenseSchema } from '@/lib/finance-validation';
import { counterSaleSchema } from '@/lib/pos-validation';
import { localDate } from '@/lib/hours';
import { newOwnerWithStore } from '../support/factory';

process.env.APP_ENCRYPTION_KEY ??= 'chave-de-desenvolvimento-com-mais-de-32-caracteres';
const TZ = 'America/Sao_Paulo';
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

async function shop(label: string) {
  const s = await newOwnerWithStore(label, { starterMenu: true });
  return { ...s, who: { tenantId: s.tenantId, userId: s.userId, ip: null } };
}
const expense = (o: Record<string, string>) => expenseSchema.parse({ description: 'Pão de hambúrguer', category: 'insumos', amount: '120,00', dueDate: '2026-12-10', ...o });

describe('financeiro: despesas', () => {
  it('valida a despesa e converte o valor em centavos', () => {
    expect(expense({})).toEqual({ id: undefined, description: 'Pão de hambúrguer', category: 'insumos', amountCents: 12000, dueDate: '2026-12-10', paidOn: null });
    expect(expense({ paid: 'on' }).paidOn).toBe('2026-12-10');
    expect(expense({ paid: 'on', paidOn: '2026-12-11' }).paidOn).toBe('2026-12-11');
    expect(() => expense({ amount: '0' })).toThrow(/Informe o valor/);
    expect(() => expense({ dueDate: '2026-02-30' })).toThrow(/vencimento/);
    expect(() => expense({ category: 'festa' })).toThrow(/categoria/);
    expect(() => expense({ description: 'x' })).toThrow(/Descreva/);
  });

  it('resultado = vendas − taxas − despesas pagas; contas vencidas e a vencer aparecem', async () => {
    const s = await shop('fin');
    const [b] = await withTenant(s.tenantId, tx => tx`SELECT id FROM products WHERE store_id = ${s.storeId} AND name = 'X-Burguer'`);
    await withTenant(s.tenantId, tx => pos.createCounterSale(tx, s.storeId, s.who, counterSaleSchema.parse({
      idempotencyKey: randomUUID(), expectedTotalCents: 5000, items: [{ productId: b.id, options: [], quantity: 2 }],
      customerName: '', phone: '', payment: 'cartao', changeFor: '', notes: '', sendToKitchen: false,
    })));
    const now = new Date();
    const today = localDate(now, TZ);
    await withTenant(s.tenantId, async tx => {
      await fin.saveExpense(tx, s.who, s.storeId, expense({ description: 'Gás', category: 'contas', amount: '30,00', dueDate: today, paid: 'on' }));
      await fin.saveExpense(tx, s.who, s.storeId, expense({ description: 'Aluguel', category: 'aluguel', amount: '800,00', dueDate: addDays(today, 3) }));
      await fin.saveExpense(tx, s.who, s.storeId, expense({ description: 'Luz atrasada', category: 'contas', amount: '50,00', dueDate: addDays(today, -40) }));
    });
    const { start, end } = periodBounds('7d', now, TZ);
    const f = await withTenant(s.tenantId, tx => fin.financeSummary(tx, s.storeId, TZ, start, end, now));
    expect(f).toMatchObject({ expensesPaidCents: 3000, upcomingCents: 80000, overdueCents: 5000, overdueCount: 1, dueThisWeek: 1, resultCents: 5000 - 3000 });
    expect(f.sales.byPayment).toEqual([{ method: 'cartao', orders: 1, revenueCents: 5000 }]);
    expect(f.byCategory).toEqual([{ category: 'contas', totalCents: 3000 }]);
    const list = await withTenant(s.tenantId, tx => fin.listExpenses(tx, s.storeId, f.from, f.to));
    // a pagar primeiro (vencida antes), depois as pagas; a vencida de 40 dias atrás entra mesmo fora do período
    expect(list.map(e => [e.description, e.paid_on !== null])).toEqual([['Luz atrasada', false], ['Aluguel', false], ['Gás', true]]);
  });

  it('pagar, reabrir, editar e apagar ficam registrados na auditoria (só valor e categoria)', async () => {
    const s = await shop('fin-ops');
    const id = await withTenant(s.tenantId, tx => fin.saveExpense(tx, s.who, s.storeId, expense({})));
    await withTenant(s.tenantId, async tx => {
      await fin.setExpensePaid(tx, s.who, s.storeId, id, '2026-12-11');
      await fin.setExpensePaid(tx, s.who, s.storeId, id, null);
      await fin.saveExpense(tx, s.who, s.storeId, expense({ id, amount: '99,90' }));
      await fin.archiveExpense(tx, s.who, s.storeId, id);
    });
    const [e] = await withPlatform(tx => tx`SELECT amount_cents, paid_on, archived_at IS NOT NULL AS gone FROM expenses WHERE id = ${id}`);
    expect(e).toEqual({ amount_cents: 9990, paid_on: null, gone: true });
    const logs = await withPlatform(tx => tx`SELECT action, metadata FROM audit_logs WHERE tenant_id = ${s.tenantId} AND action LIKE 'financeiro.%' ORDER BY created_at, id`);
    expect(logs.map(l => l.action)).toEqual(['financeiro.despesa_salva', 'financeiro.despesa_paga', 'financeiro.despesa_reaberta', 'financeiro.despesa_salva', 'financeiro.despesa_apagada']);
    expect(JSON.stringify(logs)).not.toContain('Pão');
    await expect(withTenant(s.tenantId, tx => fin.archiveExpense(tx, s.who, s.storeId, id))).rejects.toThrow(/não encontrada/);
  });

  it('uma loja não vê nem mexe nas despesas da outra', async () => {
    const a = await shop('fin-a');
    const b = await shop('fin-b');
    const id = await withTenant(a.tenantId, tx => fin.saveExpense(tx, a.who, a.storeId, expense({})));
    expect(await withTenant(b.tenantId, tx => tx`SELECT id FROM expenses`)).toEqual([]);
    await expect(withTenant(b.tenantId, tx => fin.setExpensePaid(tx, b.who, a.storeId, id, '2026-12-11'))).rejects.toThrow(/não encontrada/);
    await expect(withTenant(b.tenantId, tx => fin.saveExpense(tx, b.who, b.storeId, expense({ id })))).rejects.toThrow(/não encontrada/);
    // gravar com o tenant de outra loja é barrado pelo RLS
    await expect(withTenant(b.tenantId, tx => tx`INSERT INTO expenses (tenant_id, store_id, description, category, amount_cents, due_date)
      VALUES (${a.tenantId}, ${a.storeId}, 'Invasão', 'outros', 100, '2026-12-11')`)).rejects.toThrow();
    const [e] = await withPlatform(tx => tx`SELECT paid_on FROM expenses WHERE id = ${id}`);
    expect(e.paid_on).toBeNull();
  });
});
