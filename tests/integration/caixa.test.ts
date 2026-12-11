import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { withPlatform, withTenant } from '@/server/db';
import * as menu from '@/server/menu/service';
import * as cash from '@/server/cash/service';
import * as pos from '@/server/pos/service';
import { loadTenantAccess, requirePermission } from '@/server/authz/access';
import { productSchema } from '@/lib/menu-validation';
import { counterSaleSchema } from '@/lib/pos-validation';
import { cashMovementSchema, closeCashSchema, openCashSchema } from '@/lib/cash-validation';
import { addMember, newOwnerWithStore } from '../support/factory';

process.env.APP_ENCRYPTION_KEY ??= 'chave-de-desenvolvimento-com-mais-de-32-caracteres';

async function shop(label: string) {
  const s = await newOwnerWithStore(label);
  const who = { tenantId: s.tenantId, userId: s.userId };
  const product = await withTenant(s.tenantId, async tx => {
    const cat = await menu.saveCategory(tx, s.storeId, { ...who, canChangePrice: true }, { name: 'Lanches', description: '', kind: 'normal', pizzaMaxFlavors: 2 });
    return menu.saveProduct(tx, s.storeId, { ...who, canChangePrice: true }, productSchema.parse({ categoryId: cat, name: 'X-Burguer', description: '', price: '20,00', sizes: [], groupIds: [], available: 'on' }), null);
  });
  return { ...s, who, product };
}
type Shop = Awaited<ReturnType<typeof shop>>;
const inTx = <T>(s: Shop, fn: (tx: Parameters<Parameters<typeof withTenant>[1]>[0]) => Promise<T>) => withTenant(s.tenantId, fn);
const sale = (s: Shop, payment: 'dinheiro' | 'cartao' | 'pix', qty = 1) => inTx(s, tx => pos.createCounterSale(tx, s.storeId, s.who, counterSaleSchema.parse({
  idempotencyKey: randomUUID(), expectedTotalCents: 2000 * qty, items: [{ productId: s.product, options: [], quantity: qty, notes: '' }], payment, changeFor: '',
})));

describe('caixa', () => {
  it('abre, soma vendas em dinheiro, sangria e suprimento, e fecha conferindo', async () => {
    const s = await shop('caixa-ok');
    await sale(s, 'dinheiro'); // antes de abrir: não entra
    const { id } = await inTx(s, tx => cash.openSession(tx, s.storeId, s.who, openCashSchema.parse({ opening: '100,00' }).opening));
    await sale(s, 'dinheiro', 2);  // 40
    await sale(s, 'cartao');       // 20 (não entra na gaveta)
    await sale(s, 'pix');          // 20
    await inTx(s, tx => cash.addMovement(tx, s.storeId, s.who, id, 'suprimento', 5000, 'mais troco'));
    await inTx(s, tx => cash.addMovement(tx, s.storeId, s.who, id, 'sangria', 3000, 'pagamento do gás'));
    const cur = (await inTx(s, tx => cash.currentSession(tx, s.storeId)))!;
    expect(cur.summary).toMatchObject({ openingCents: 10000, suppliesCents: 5000, withdrawalsCents: 3000, expectedCents: 10000 + 5000 - 3000 + 4000 });
    expect(cur.summary.sales).toMatchObject({ dinheiro: 4000, cartao: 2000, pix: 2000, count: 3 });
    expect(cur.movements.map(m => [m.kind, m.amountCents, m.by])).toEqual([['suprimento', 5000, 'Dono caixa-ok'], ['sangria', 3000, 'Dono caixa-ok']]);

    // Sangria maior que a gaveta é recusada.
    await expect(inTx(s, tx => cash.addMovement(tx, s.storeId, s.who, id, 'sangria', 999999, 'erro'))).rejects.toThrow('passa do dinheiro');
    // Diferença exige explicação.
    await expect(inTx(s, tx => cash.closeSession(tx, s.storeId, s.who, id, 15500, ''))).rejects.toThrow('Faltaram R$ 5,00');
    const r = await inTx(s, tx => cash.closeSession(tx, s.storeId, s.who, id, 15500, 'troco errado'));
    expect(r).toEqual({ expectedCents: 16000, countedCents: 15500, differenceCents: -500 });
    expect(await inTx(s, tx => cash.currentSession(tx, s.storeId))).toBeNull();
    const [closed] = await inTx(s, tx => cash.listClosed(tx, s.storeId));
    expect(closed).toMatchObject({ expectedCents: 16000, countedCents: 15500, differenceCents: -500 });
    // Venda depois do fechamento não muda o caixa fechado.
    await sale(s, 'dinheiro');
    expect((await inTx(s, tx => cash.getSession(tx, s.storeId, id)))!.summary.expectedCents).toBe(16000);
    // Fechado não aceita movimento.
    await expect(inTx(s, tx => cash.addMovement(tx, s.storeId, s.who, id, 'suprimento', 100, 'tarde'))).rejects.toThrow('já foi fechado');

    const logs = await withPlatform(tx => tx`SELECT action, metadata FROM audit_logs WHERE tenant_id = ${s.tenantId} AND action LIKE 'caixa.%' ORDER BY id`);
    expect(logs.map(l => l.action)).toEqual(['caixa.aberto', 'caixa.suprimento', 'caixa.sangria', 'caixa.fechado']);
    expect(logs[3].metadata).toMatchObject({ esperado: 16000, contado: 15500, diferenca: -500 });
  });

  it('só um caixa aberto por loja; validação dos valores', async () => {
    const s = await shop('caixa-um');
    await inTx(s, tx => cash.openSession(tx, s.storeId, s.who, 0));
    await expect(inTx(s, tx => cash.openSession(tx, s.storeId, s.who, 0))).rejects.toThrow('Já existe um caixa aberto');
    // O banco também segura (índice único parcial).
    await expect(withPlatform(tx => tx`INSERT INTO cash_sessions (tenant_id, store_id, opening_cents) VALUES (${s.tenantId}, ${s.storeId}, 0)`)).rejects.toThrow(/cash_sessions_um_aberto/);
    expect(() => cashMovementSchema.parse({ sessionId: randomUUID(), kind: 'sangria', amount: '0', reason: 'xx' })).toThrow();
    expect(() => closeCashSchema.parse({ sessionId: randomUUID(), counted: 'abc' })).toThrow();
    expect(openCashSchema.parse({ opening: '' }).opening).toBe(0);
  });

  it('isolamento entre lojas e papéis (caixa opera, só gerente/dono fecha)', async () => {
    const a = await shop('caixa-a');
    const b = await shop('caixa-b');
    const { id } = await inTx(a, tx => cash.openSession(tx, a.storeId, a.who, 1000));
    await expect(inTx(b, tx => cash.addMovement(tx, b.storeId, b.who, id, 'suprimento', 100, 'invasão'))).rejects.toThrow('não encontrado');
    await expect(inTx(b, tx => cash.closeSession(tx, a.storeId, b.who, id, 0, 'x'))).rejects.toThrow('não encontrado');
    expect(await inTx(b, tx => tx`SELECT * FROM cash_sessions WHERE id = ${id}`)).toHaveLength(0);
    expect(await inTx(b, tx => cash.currentSession(tx, b.storeId))).toBeNull();
    await expect(inTx(b, tx => tx`INSERT INTO cash_movements (tenant_id, store_id, session_id, kind, amount_cents, reason) VALUES (${a.tenantId}, ${a.storeId}, ${id}, 'sangria', 100, 'xxx')`)).rejects.toThrow(/row-level security/);

    const access = async (role: string) => withPlatform(async tx => loadTenantAccess(tx, await addMember(a.tenantId, role, `${role}-cx`), a.tenantId));
    const caixa = await access('caixa');
    requirePermission(caixa, 'caixa.operar');
    expect(() => requirePermission(caixa, 'caixa.fechar')).toThrow();
    const gerente = await access('gerente');
    requirePermission(gerente, 'caixa.fechar');
    const garcom = await access('garcom');
    expect(() => requirePermission(garcom, 'caixa.operar')).toThrow();
  });
});
