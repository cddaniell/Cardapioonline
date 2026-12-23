import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { withPlatform, withTenant } from '@/server/db';
import * as admin from '@/server/orders/admin';
import * as pos from '@/server/pos/service';
import * as staff from '@/server/staff/service';
import { checkCredentials, changePassword } from '@/server/auth/service';
import { loadTenantAccess } from '@/server/authz/access';
import { counterSaleSchema } from '@/lib/pos-validation';
import { newOwnerWithStore } from '../support/factory';

process.env.APP_ENCRYPTION_KEY ??= 'chave-de-desenvolvimento-com-mais-de-32-caracteres';
const TZ = 'America/Sao_Paulo';

/** Loja como no cadastro real: X-Burguer (25,00), refrigerante (6,00) e as 10 mesas. */
async function shop(label: string) {
  const s = await newOwnerWithStore(label, { starterMenu: true });
  const who = { tenantId: s.tenantId, userId: s.userId };
  const ids = await withTenant(s.tenantId, async tx => {
    const [b] = await tx`SELECT id FROM products WHERE store_id = ${s.storeId} AND name = 'X-Burguer'`;
    const [r] = await tx`SELECT id FROM products WHERE store_id = ${s.storeId} AND name LIKE 'Refrigerante%'`;
    return { burger: b.id as string, soda: r.id as string };
  });
  return { ...s, who, ...ids };
}
type Shop = Awaited<ReturnType<typeof shop>>;

const sale = (s: Shop, o: Partial<{ qty: number; expected: number; kitchen: boolean; key: string; payment: string; received: string; phone: string }> = {}) => counterSaleSchema.parse({
  idempotencyKey: o.key ?? randomUUID(), expectedTotalCents: o.expected ?? 2500 * (o.qty ?? 1) + 600,
  items: [{ productId: s.burger, options: [], quantity: o.qty ?? 1 }, { productId: s.soda, options: [], quantity: 1 }],
  customerName: '', phone: o.phone ?? '', payment: o.payment ?? 'dinheiro', changeFor: o.received ?? '', notes: '', sendToKitchen: o.kitchen ?? false,
});
const item = (productId: string, quantity = 1) => ({ productId, options: [], quantity, notes: '' });

describe('PDV (balcão)', () => {
  it('registra a venda concluída, fora do limite do plano, e entra nas vendas do dia', async () => {
    const s = await shop('pdv');
    const r = await withTenant(s.tenantId, tx => pos.createCounterSale(tx, s.storeId, s.who, sale(s, { qty: 2, received: '60,00' })));
    expect(r).toMatchObject({ number: 1, created: true, totalCents: 5600 });
    const [o] = await withTenant(s.tenantId, tx => tx`SELECT channel, status, customer_name, customer_phone, payment_method, change_for_cents, total_cents FROM orders WHERE id = ${r.orderId}`);
    expect(o).toEqual({ channel: 'balcao', status: 'concluido', customer_name: 'Cliente no balcão', customer_phone: null, payment_method: 'dinheiro', change_for_cents: 6000, total_cents: 5600 });
    const fees = await withTenant(s.tenantId, tx => tx`SELECT 1 FROM order_platform_fees WHERE order_id = ${r.orderId}`);
    expect(fees).toHaveLength(0);
    const day = await withTenant(s.tenantId, tx => admin.daySummary(tx, s.storeId, TZ, new Date()));
    expect(day).toMatchObject({ orders: 1, totalCents: 5600 });
    const { start, end } = admin.dayBounds(new Date(), TZ);
    expect(await withTenant(s.tenantId, tx => pos.counterSalesToday(tx, s.storeId, start, end))).toEqual({ count: 1, totalCents: 5600, byPayment: { dinheiro: 5600, cartao: 0, pix: 0 } });
    // venda concluída não aparece na fila de pedidos em aberto
    expect(await withTenant(s.tenantId, tx => admin.listOrders(tx, s.storeId, 'abertos', TZ, new Date()))).toEqual([]);
  });

  it('"mandar para o preparo" coloca a venda na fila de Pedidos; repetir o envio não duplica', async () => {
    const s = await shop('pdv-cozinha');
    const key = randomUUID();
    const a = await withTenant(s.tenantId, tx => pos.createCounterSale(tx, s.storeId, s.who, sale(s, { kitchen: true, key, payment: 'pix', phone: '(11) 97777-6666' })));
    const b = await withTenant(s.tenantId, tx => pos.createCounterSale(tx, s.storeId, s.who, sale(s, { kitchen: true, key, payment: 'pix', phone: '(11) 97777-6666' })));
    expect(b).toMatchObject({ orderId: a.orderId, created: false });
    const list = await withTenant(s.tenantId, tx => admin.listOrders(tx, s.storeId, 'abertos', TZ, new Date()));
    expect(list.map(o => [o.number, o.status, o.channel])).toEqual([[1, 'confirmado', 'balcao']]);
    await expect(withTenant(s.tenantId, tx => pos.createCounterSale(tx, s.storeId, s.who, sale(s, { kitchen: false, key })))).rejects.toThrow(/outros itens/);
  });

  it('recusa preço desatualizado, troco menor que o total e produto indisponível', async () => {
    const s = await shop('pdv-regras');
    await expect(withTenant(s.tenantId, tx => pos.createCounterSale(tx, s.storeId, s.who, sale(s, { expected: 1000 })))).rejects.toThrow(/preços do cardápio mudaram/);
    await expect(withTenant(s.tenantId, tx => pos.createCounterSale(tx, s.storeId, s.who, sale(s, { received: '10,00' })))).rejects.toThrow(/maior que o total/);
    await withTenant(s.tenantId, tx => tx`UPDATE products SET is_available = false WHERE id = ${s.soda}`);
    await expect(withTenant(s.tenantId, tx => pos.createCounterSale(tx, s.storeId, s.who, sale(s)))).rejects.toThrow();
    const [{ n }] = await withTenant(s.tenantId, tx => tx`SELECT count(*)::int AS n FROM orders WHERE store_id = ${s.storeId}`);
    expect(n).toBe(0);
  });

  it('pedido online continua exigindo telefone (regra no banco)', async () => {
    const s = await shop('pdv-telefone');
    const r = await withTenant(s.tenantId, tx => pos.createCounterSale(tx, s.storeId, s.who, sale(s)));
    await expect(withTenant(s.tenantId, tx => tx`UPDATE orders SET channel = 'online' WHERE id = ${r.orderId}`)).rejects.toThrow(/orders_telefone_online/);
  });
});

describe('mesas e comandas', () => {
  it('a loja nasce com 10 mesas e o módulo desligado; desligado não abre comanda', async () => {
    const s = await shop('mesas-off');
    const tables = await withTenant(s.tenantId, tx => pos.listTables(tx, s.storeId));
    expect(tables.map(t => t.name)).toEqual(Array.from({ length: 10 }, (_, i) => `Mesa ${i + 1}`));
    expect(await withTenant(s.tenantId, tx => pos.tablesEnabled(tx, s.storeId))).toBe(false);
    await expect(withTenant(s.tenantId, tx => pos.openTab(tx, s.storeId, s.who, tables[0].id, ''))).rejects.toThrow(/desligadas/);
  });

  it('abre a comanda, lança e retira itens, fecha com o pagamento e conta nas vendas sem taxa', async () => {
    const s = await shop('mesas');
    await withTenant(s.tenantId, tx => pos.setTablesEnabled(tx, s.storeId, s.who, true));
    const [mesa1] = await withTenant(s.tenantId, tx => pos.listTables(tx, s.storeId));
    const t = await withTenant(s.tenantId, tx => pos.openTab(tx, s.storeId, s.who, mesa1.id, 'João'));
    expect(t.created).toBe(true);
    // abrir de novo a mesma mesa devolve a mesma comanda
    expect(await withTenant(s.tenantId, tx => pos.openTab(tx, s.storeId, s.who, mesa1.id, ''))).toEqual({ orderId: t.orderId, created: false });

    await withTenant(s.tenantId, tx => pos.addToTab(tx, s.storeId, s.who, t.orderId, [item(s.burger, 2)]));
    await withTenant(s.tenantId, tx => pos.addToTab(tx, s.storeId, s.who, t.orderId, [item(s.soda, 1)]));
    let tab = await withTenant(s.tenantId, tx => pos.loadTab(tx, s.storeId, t.orderId));
    expect(tab).toMatchObject({ label: 'João', tableName: 'Mesa 1', totalCents: 5600, open: true });
    expect(tab!.items.map(i => [i.name, i.quantity])).toEqual([['X-Burguer', 2], ['Refrigerante lata 350 ml', 1]]);
    await withTenant(s.tenantId, tx => pos.removeTabItem(tx, s.storeId, s.who, t.orderId, tab!.items[1].id));
    tab = await withTenant(s.tenantId, tx => pos.loadTab(tx, s.storeId, t.orderId));
    expect(tab!.totalCents).toBe(5000);

    // comanda aberta: ocupa a mesa, fica fora da fila de pedidos e não pode ser movida por lá
    expect((await withTenant(s.tenantId, tx => pos.listTables(tx, s.storeId)))[0].tab).toMatchObject({ orderId: t.orderId, totalCents: 5000, items: 2 });
    expect(await withTenant(s.tenantId, tx => admin.listOrders(tx, s.storeId, 'abertos', TZ, new Date()))).toEqual([]);
    await expect(withTenant(s.tenantId, tx => admin.changeStatus(tx, s.storeId, s.who, t.orderId, 'confirmado', 'em_preparo'))).rejects.toThrow(/comanda aberta/);
    await expect(withTenant(s.tenantId, tx => pos.setTablesEnabled(tx, s.storeId, s.who, false))).rejects.toThrow(/comanda\(s\) aberta/);

    await expect(withTenant(s.tenantId, tx => pos.closeTab(tx, s.storeId, s.who, t.orderId, 'dinheiro', 2000))).rejects.toThrow(/maior que o total/);
    const closed = await withTenant(s.tenantId, tx => pos.closeTab(tx, s.storeId, s.who, t.orderId, 'cartao', null));
    expect(closed).toEqual({ number: 1, totalCents: 5000 });
    const [o] = await withTenant(s.tenantId, tx => tx`SELECT status, tab_open, payment_method, channel FROM orders WHERE id = ${t.orderId}`);
    expect(o).toEqual({ status: 'concluido', tab_open: false, payment_method: 'cartao', channel: 'mesa' });
    expect(await withTenant(s.tenantId, tx => tx`SELECT 1 FROM order_platform_fees WHERE order_id = ${t.orderId}`)).toHaveLength(0);
    expect((await withTenant(s.tenantId, tx => admin.daySummary(tx, s.storeId, TZ, new Date()))).totalCents).toBe(5000);
    // mesa livre de novo; fechar outra vez é recusado
    expect((await withTenant(s.tenantId, tx => pos.listTables(tx, s.storeId)))[0].tab).toBeNull();
    await expect(withTenant(s.tenantId, tx => pos.closeTab(tx, s.storeId, s.who, t.orderId, 'pix', null))).rejects.toThrow(/já foi fechada/);
    await withTenant(s.tenantId, tx => pos.setTablesEnabled(tx, s.storeId, s.who, false));
  });

  it('comanda vazia não fecha; cancelar libera a mesa e não conta nas vendas', async () => {
    const s = await shop('mesas-cancelar');
    await withTenant(s.tenantId, tx => pos.setTablesEnabled(tx, s.storeId, s.who, true));
    const [m] = await withTenant(s.tenantId, tx => pos.listTables(tx, s.storeId));
    const t = await withTenant(s.tenantId, tx => pos.openTab(tx, s.storeId, s.who, m.id, ''));
    await expect(withTenant(s.tenantId, tx => pos.closeTab(tx, s.storeId, s.who, t.orderId, 'pix', null))).rejects.toThrow(/vazia/);
    await withTenant(s.tenantId, tx => pos.addToTab(tx, s.storeId, s.who, t.orderId, [item(s.burger)]));
    await withTenant(s.tenantId, tx => pos.cancelTab(tx, s.storeId, s.who, t.orderId, 'cliente foi embora'));
    expect((await withTenant(s.tenantId, tx => admin.daySummary(tx, s.storeId, TZ, new Date()))).totalCents).toBe(0);
    expect((await withTenant(s.tenantId, tx => pos.listTables(tx, s.storeId)))[0].tab).toBeNull();
  });

  it('o banco garante uma comanda aberta por mesa', async () => {
    const s = await shop('mesas-banco');
    await withTenant(s.tenantId, tx => pos.setTablesEnabled(tx, s.storeId, s.who, true));
    const [m] = await withTenant(s.tenantId, tx => pos.listTables(tx, s.storeId));
    const t = await withTenant(s.tenantId, tx => pos.openTab(tx, s.storeId, s.who, m.id, ''));
    await expect(withTenant(s.tenantId, tx => tx`INSERT INTO orders (tenant_id, store_id, number, channel, fulfillment, customer_name, payment_method, subtotal_cents, total_cents, idempotency_key, request_hash, status, table_id, tab_open)
      VALUES (${s.tenantId}, ${s.storeId}, 99, 'mesa', 'retirada', 'Outra', 'pix', 0, 0, ${randomUUID()}, 'x', 'confirmado', ${m.id}, true)`)).rejects.toThrow(/orders_uma_comanda_por_mesa/);
    expect(t.created).toBe(true);
  });

  it('renomeia, acrescenta e retira mesas; mesa com comanda aberta não sai', async () => {
    const s = await shop('mesas-editar');
    await withTenant(s.tenantId, tx => pos.setTablesEnabled(tx, s.storeId, s.who, true));
    const all = await withTenant(s.tenantId, tx => pos.listTables(tx, s.storeId));
    await withTenant(s.tenantId, tx => pos.openTab(tx, s.storeId, s.who, all[1].id, ''));
    await expect(withTenant(s.tenantId, tx => pos.saveTables(tx, s.storeId, s.who, [{ id: all[0].id, name: 'Varanda' }]))).rejects.toThrow(/comanda aberta/);
    await withTenant(s.tenantId, tx => pos.saveTables(tx, s.storeId, s.who, [{ id: all[0].id, name: 'Varanda' }, { id: all[1].id, name: 'Mesa 2' }, { name: 'Balcão alto' }]));
    expect((await withTenant(s.tenantId, tx => pos.listTables(tx, s.storeId))).map(t => t.name)).toEqual(['Varanda', 'Mesa 2', 'Balcão alto']);
    await expect(withTenant(s.tenantId, tx => pos.saveTables(tx, s.storeId, s.who, [{ name: 'A' }, { name: 'a' }]))).rejects.toThrow(/mesmo nome/);
  });
});

describe('funcionários', () => {
  const pass = 'senha-inicial-123';
  it('o dono cadastra um atendente: ele entra com e-mail e senha e só tem o papel dado', async () => {
    const s = await shop('equipe');
    const a = { ...s.who, roleKey: 'proprietario' };
    const email = `atendente-${randomUUID().slice(0, 8)}@exemplo.test`;
    const r = await withTenant(s.tenantId, tx => staff.addStaff(tx, a, { name: 'Bia Atendente', email, whatsapp: '11966665555', roleKey: 'atendente', password: pass }));
    expect(r.existing).toBe(false);
    const uid = await withPlatform(tx => checkCredentials(tx, email, pass));
    expect(uid).toBe(r.userId);
    const acc = await withPlatform(tx => loadTenantAccess(tx, r.userId, s.tenantId));
    expect(acc!.roleKey).toBe('atendente');
    expect(acc!.permissions.has('pedidos.criar')).toBe(true);
    expect(acc!.permissions.has('funcionarios.gerenciar')).toBe(false);
    // repetir o cadastro é recusado
    await expect(withTenant(s.tenantId, tx => staff.addStaff(tx, a, { name: 'Bia', email, whatsapp: '11966665555', roleKey: 'atendente', password: pass }))).rejects.toThrow(/já faz parte/);

    const list = await withTenant(s.tenantId, tx => staff.listStaff(tx, s.tenantId, s.userId));
    const bia = list.find(m => m.userId === r.userId)!;
    await withTenant(s.tenantId, tx => staff.changeStaffRole(tx, a, bia.membershipId, 'caixa'));
    expect((await withPlatform(tx => loadTenantAccess(tx, r.userId, s.tenantId)))!.roleKey).toBe('caixa');
    await withTenant(s.tenantId, tx => staff.setStaffActive(tx, a, bia.membershipId, false));
    expect(await withPlatform(tx => loadTenantAccess(tx, r.userId, s.tenantId))).toBeNull();
    await withTenant(s.tenantId, tx => staff.setStaffActive(tx, a, bia.membershipId, true));
    expect(await withPlatform(tx => loadTenantAccess(tx, r.userId, s.tenantId))).not.toBeNull();
    // auditoria sem e-mail nem nome
    const logs = await withTenant(s.tenantId, tx => tx`SELECT metadata::text AS m FROM audit_logs WHERE tenant_id = ${s.tenantId} AND action LIKE 'funcionario.%'`);
    expect(logs.length).toBeGreaterThanOrEqual(4);
    for (const l of logs) { expect(l.m).not.toContain(email); expect(l.m).not.toContain('Bia'); }
  });

  it('e-mail que já tem conta só ganha o vínculo (a senha dela não muda)', async () => {
    const A = await shop('equipe-a');
    const B = await shop('equipe-b');
    const [{ email }] = await withPlatform(tx => tx`SELECT email FROM users WHERE id = ${A.userId}`);
    const r = await withTenant(B.tenantId, tx => staff.addStaff(tx, { ...B.who, roleKey: 'proprietario' }, { name: 'Outro nome', email, whatsapp: '11966665555', roleKey: 'garcom', password: 'outra-senha-999' }));
    expect(r).toEqual({ userId: A.userId, existing: true });
    expect(await withPlatform(tx => checkCredentials(tx, email, 'senha-forte-123'))).toBe(A.userId);
    expect(await withPlatform(tx => checkCredentials(tx, email, 'outra-senha-999'))).toBeNull();
  });

  it('ninguém vira proprietário; gerente não cria gerente; ninguém mexe no próprio acesso nem no do dono', async () => {
    const s = await shop('equipe-regras');
    const owner = { ...s.who, roleKey: 'proprietario' };
    const mk = (roleKey: string, a = owner) => withTenant(s.tenantId, tx => staff.addStaff(tx, a, { name: 'Pessoa', email: `p-${randomUUID().slice(0, 8)}@exemplo.test`, whatsapp: '11966665555', roleKey, password: pass }));
    await expect(mk('proprietario')).rejects.toThrow(/Papel inválido/);
    const g = await mk('gerente');
    const manager = { tenantId: s.tenantId, userId: g.userId, roleKey: 'gerente' };
    await expect(mk('gerente', manager)).rejects.toThrow(/Só o proprietário/);
    await mk('cozinha', manager);
    const list = await withTenant(s.tenantId, tx => staff.listStaff(tx, s.tenantId, s.userId));
    const ownerRow = list.find(m => m.roleKey === 'proprietario')!;
    const mgrRow = list.find(m => m.roleKey === 'gerente')!;
    await expect(withTenant(s.tenantId, tx => staff.setStaffActive(tx, manager, ownerRow.membershipId, false))).rejects.toThrow(/proprietário não pode/);
    await expect(withTenant(s.tenantId, tx => staff.setStaffActive(tx, manager, mgrRow.membershipId, false))).rejects.toThrow(/próprio acesso/);
    await expect(withTenant(s.tenantId, tx => staff.setStaffActive(tx, owner, ownerRow.membershipId, false))).rejects.toThrow(/próprio acesso/);
    expect((await withTenant(s.tenantId, tx => staff.assignableRoles(tx, 'gerente'))).map(r => r.key)).not.toContain('gerente');
  });

  it('a pessoa troca a própria senha com a senha atual', async () => {
    const s = await shop('equipe-senha');
    const [{ email }] = await withPlatform(tx => tx`SELECT email FROM users WHERE id = ${s.userId}`);
    await expect(withPlatform(tx => changePassword(tx, s.userId, randomUUID(), 'errada', 'nova-senha-456'))).rejects.toThrow(/não confere/);
    await withPlatform(tx => changePassword(tx, s.userId, randomUUID(), 'senha-forte-123', 'nova-senha-456'));
    expect(await withPlatform(tx => checkCredentials(tx, email, 'nova-senha-456'))).toBe(s.userId);
  });
});

describe('isolamento entre lojas', () => {
  it('uma loja não mexe nas mesas, comandas, vendas nem na equipe de outra', async () => {
    const A = await shop('iso-pdv-a');
    const B = await shop('iso-pdv-b');
    await withTenant(A.tenantId, tx => pos.setTablesEnabled(tx, A.storeId, A.who, true));
    await withTenant(B.tenantId, tx => pos.setTablesEnabled(tx, B.storeId, B.who, true));
    const [ma] = await withTenant(A.tenantId, tx => pos.listTables(tx, A.storeId));
    const t = await withTenant(A.tenantId, tx => pos.openTab(tx, A.storeId, A.who, ma.id, ''));
    // B usando o próprio contexto com ids de A
    await expect(withTenant(B.tenantId, tx => pos.openTab(tx, B.storeId, B.who, ma.id, ''))).rejects.toThrow(/Mesa não encontrada/);
    await expect(withTenant(B.tenantId, tx => pos.addToTab(tx, B.storeId, B.who, t.orderId, [item(B.burger)]))).rejects.toThrow(/já foi fechada ou não existe/);
    await expect(withTenant(B.tenantId, tx => pos.closeTab(tx, B.storeId, B.who, t.orderId, 'pix', null))).rejects.toThrow(/não existe/);
    expect(await withTenant(B.tenantId, tx => pos.loadTab(tx, A.storeId, t.orderId))).toBeNull();
    expect(await withTenant(B.tenantId, tx => pos.listTables(tx, A.storeId))).toEqual([]);
    // produto de A não entra na venda de B
    await expect(withTenant(B.tenantId, tx => pos.createCounterSale(tx, B.storeId, B.who, sale(A)))).rejects.toThrow();
    // equipe
    const aStaff = await withTenant(A.tenantId, tx => staff.listStaff(tx, A.tenantId, A.userId));
    expect((await withTenant(B.tenantId, tx => staff.listStaff(tx, A.tenantId, B.userId)))).toEqual([]);
    const fakeOwner = { ...B.who, roleKey: 'proprietario' };
    await expect(withTenant(B.tenantId, tx => staff.setStaffActive(tx, fakeOwner, aStaff[0].membershipId, false))).rejects.toThrow(/não encontrada/);
    await withTenant(A.tenantId, tx => pos.cancelTab(tx, A.storeId, A.who, t.orderId, 'teste'));
  });
});
