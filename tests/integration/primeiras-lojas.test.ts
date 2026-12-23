import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { withPlatform, withTenant } from '@/server/db';
import * as menu from '@/server/menu/service';
import * as ops from '@/server/stores/settings';
import * as admin from '@/server/orders/admin';
import { placeOrder } from '@/server/orders/checkout';
import { createTestOrder, TEST_PHONE } from '@/server/orders/test-order';
import { loadStorefront } from '@/server/storefront/service';
import { orderAlerts } from '@/server/billing/invoices';
import { countPlanOrders } from '@/server/billing/subscription';
import { setStoreDemo } from '@/server/admin/service';
import { activationFunnel, stalledStores, storeSetup } from '@/server/activation/service';
import { listPrivacyRequests, refusePrivacyRequest, resolvePrivacyRequest, submitPrivacyRequest, REMOVED_NAME, REMOVED_PHONE } from '@/server/privacy/requests';
import { checkoutSchema } from '@/lib/order-validation';
import { fulfillmentSchema } from '@/lib/store-validation';
import { productSchema } from '@/lib/menu-validation';
import { privacySchema } from '@/lib/privacy';
import { newOwnerWithStore } from '../support/factory';

process.env.APP_ENCRYPTION_KEY ??= 'chave-de-desenvolvimento-com-mais-de-32-caracteres';
const TZ = 'America/Sao_Paulo';

async function shop(label: string, opts: { publish?: boolean; product?: boolean } = {}) {
  const s = await newOwnerWithStore(label);
  const who = { tenantId: s.tenantId, userId: s.userId };
  const ids = await withTenant(s.tenantId, async tx => {
    await ops.saveFulfillment(tx, s.storeId, who, fulfillmentSchema.parse({ delivery: 'on', pickup: 'on', cash: 'on', pix: 'on', pickupEta: '15',
      areas: JSON.stringify([{ name: 'Centro', fee: '5,00', minOrder: '', eta: 40, active: true }]) }));
    const [area] = await tx`SELECT id FROM delivery_areas WHERE store_id = ${s.storeId}`;
    let product: string | null = null;
    if (opts.product !== false) {
      const cat = await menu.saveCategory(tx, s.storeId, { ...who, canChangePrice: true }, { name: 'Lanches', description: '', kind: 'normal', pizzaMaxFlavors: 2 });
      product = await menu.saveProduct(tx, s.storeId, { ...who, canChangePrice: true }, productSchema.parse({ categoryId: cat, name: 'X-Burguer', description: '', price: '20,00', sizes: [], groupIds: [], available: 'on' }), null);
    }
    if (opts.publish !== false) await tx`UPDATE stores SET is_published = true WHERE id = ${s.storeId}`;
    return { areaId: area.id as string, product };
  });
  return { ...s, who, ...ids };
}
type Shop = Awaited<ReturnType<typeof shop>>;

const place = (s: Shop, phone = '11988887777', delivery = true) => withPlatform(tx => placeOrder(tx, s.slug, checkoutSchema.parse({
  idempotencyKey: randomUUID(), expectedTotalCents: 2000 + (delivery ? 500 : 0),
  items: [{ productId: s.product!, options: [], quantity: 1, notes: 'sem cebola' }],
  name: 'Maria Cliente', phone, fulfillment: delivery ? 'entrega' : 'retirada', areaId: delivery ? s.areaId : null,
  street: 'Rua A', streetNumber: '10', complement: 'casa 2', reference: 'perto da praça', payment: 'pix', changeFor: '', notes: 'tocar a campainha',
}), { ip: null }));

const finish = async (s: Shop, id: string, delivery = false) => {
  const out = delivery ? 'saiu_entrega' : 'pronto_retirada';
  for (const [a, b] of [['novo', 'confirmado'], ['confirmado', 'em_preparo'], ['em_preparo', out], [out, 'concluido']] as const)
    await withTenant(s.tenantId, tx => admin.changeStatus(tx, s.storeId, s.who, id, a, b));
};

describe('pedido de teste', () => {
  it('chega no painel com som, pode ser concluído, não conta no plano nem entra nas vendas', async () => {
    const s = await shop('teste-ok');
    const before = await withTenant(s.tenantId, tx => admin.pulse(tx, s.storeId, new Date()));
    const t = await withTenant(s.tenantId, tx => createTestOrder(tx, s.storeId, s.who));
    expect(t.number).toBe(1);
    // aparece para o aviso de pedido novo e na lista, marcado como teste
    const after = await withTenant(s.tenantId, tx => admin.pulse(tx, s.storeId, new Date()));
    expect(after.novos).toBe(before.novos + 1);
    const list = await withTenant(s.tenantId, tx => admin.listOrders(tx, s.storeId, 'abertos', TZ, new Date()));
    expect(list.map(o => [o.number, o.isTest, o.customerName])).toEqual([[1, true, 'Cliente de teste']]);
    // segue o fluxo normal (retirada, Pix) até concluir
    await finish(s, t.orderId);
    const [o] = await withTenant(s.tenantId, tx => tx`SELECT status, customer_phone, channel FROM orders WHERE id = ${t.orderId}`);
    expect(o).toMatchObject({ status: 'concluido', customer_phone: TEST_PHONE, channel: 'online' });
    // não conta no plano do mês, nada nas vendas do dia
    expect(await withPlatform(tx => countPlanOrders(tx, s.tenantId, new Date(Date.now() - 86_400_000), new Date(Date.now() + 86_400_000)))).toBe(0);
    const day = await withTenant(s.tenantId, tx => admin.daySummary(tx, s.storeId, TZ, new Date()));
    expect(day).toMatchObject({ orders: 0, totalCents: 0, top: [] });
    // o passo "pedido de teste" fica marcado
    const setup = await withTenant(s.tenantId, tx => storeSetup(tx, s.storeId));
    expect(setup.steps.find(x => x.key === 'teste')!.done).toBe(true);
    // número continua na sequência para o próximo pedido real
    const real = await place(s, '11977776666', false);
    expect(real.number).toBe(2);
    await finish(s, real.orderId);
    // o pedido real concluído conta no plano; nenhuma taxa por pedido é gravada
    expect(await withPlatform(tx => countPlanOrders(tx, s.tenantId, new Date(Date.now() - 86_400_000), new Date(Date.now() + 86_400_000)))).toBe(1);
    expect(await withPlatform(tx => tx`SELECT 1 FROM order_platform_fees WHERE order_id = ${real.orderId}`)).toHaveLength(0);
  });

  it('não entra nos alertas de pedidos nem conta como pedido real no funil', async () => {
    const s = await shop('teste-alerta');
    const t = await withTenant(s.tenantId, tx => createTestOrder(tx, s.storeId, s.who));
    await withPlatform(async tx => {
      // O funil mostra as primeiras 100 lojas em ordem de criação.
      await tx`UPDATE stores SET created_at = '2000-01-01T00:00:00Z' WHERE id = ${s.storeId}`;
      await tx`UPDATE orders SET created_at = now() - interval '2 days' WHERE id = ${t.orderId}`;
    });
    const alerts = await withPlatform(orderAlerts);
    expect(alerts.find(a => a.slug === s.slug)).toBeUndefined();
    const stalled = await withPlatform(stalledStores);
    expect(stalled.find(r => r.slug === s.slug)?.step).toBe('sem_pedido');
  });

  it('exige um produto disponível sem adicional obrigatório e limita a 5 por hora', async () => {
    const empty = await shop('teste-vazio', { product: false });
    await expect(withTenant(empty.tenantId, tx => createTestOrder(tx, empty.storeId, empty.who))).rejects.toThrow('Cadastre pelo menos um produto');
    const s = await shop('teste-limite');
    for (let i = 0; i < 5; i++) await withTenant(s.tenantId, tx => createTestOrder(tx, s.storeId, s.who));
    await expect(withTenant(s.tenantId, tx => createTestOrder(tx, s.storeId, s.who))).rejects.toThrow('Muitas tentativas');
  });

  it('o banco recusa pedido marcado como teste com telefone de cliente real', async () => {
    const s = await shop('teste-banco');
    const { orderId } = await place(s);
    await expect(withPlatform(tx => tx`UPDATE orders SET is_test = true WHERE id = ${orderId}`)).rejects.toThrow(/orders_test_customer/);
  });
});

describe('loja de demonstração', () => {
  it('mostra o cardápio, recusa pedidos e sai do funil; o superadmin liga e desliga com auditoria', async () => {
    const s = await shop('demo');
    const [{ id: adminId }] = await withPlatform(tx => tx`SELECT id FROM users WHERE id = ${s.userId}`);
    const before = await withPlatform(activationFunnel);
    await withPlatform(tx => setStoreDemo(tx, adminId, s.storeId, true, null));
    const store = await withPlatform(tx => loadStorefront(tx, s.slug, null));
    expect(store!.demo).toBe(true);
    await expect(place(s)).rejects.toThrow('demonstração');
    const after = await withPlatform(activationFunnel);
    expect(after.registered).toBe(before.registered - 1);
    await withPlatform(tx => setStoreDemo(tx, adminId, s.storeId, false, null));
    expect((await place(s)).number).toBe(1);
    const logs = await withPlatform(tx => tx`SELECT action FROM audit_logs WHERE target_id = ${s.storeId} AND action LIKE 'loja.demonstracao%' ORDER BY id`);
    expect(logs.map(l => l.action)).toEqual(['loja.demonstracao_ligada', 'loja.demonstracao_desligada']);
  });
});

describe('privacidade (LGPD)', () => {
  const ask = (s: Shop, kind: 'acesso' | 'exclusao', phone = '(11) 98888-7777') =>
    withPlatform(tx => submitPrivacyRequest(tx, s.slug, privacySchema.parse({ kind, name: 'Maria Cliente', phone, message: 'quero saber' }), { ip: null }));

  it('apaga os dados do cliente dos pedidos finalizados, mantém valores e não mexe em outros clientes', async () => {
    const s = await shop('lgpd-apagar');
    const a = await place(s);
    const b = await place(s);
    const other = await place(s, '11955554444');
    await finish(s, a.orderId, true);
    await withTenant(s.tenantId, tx => admin.cancelOrder(tx, s.storeId, s.who, b.orderId, 'novo', 'cliente desistiu'));
    const { protocol } = await ask(s, 'exclusao');
    expect(protocol).toMatch(/^[A-Z0-9]{8}$/);

    const [req] = await withTenant(s.tenantId, tx => listPrivacyRequests(tx, s.storeId));
    expect(req).toMatchObject({ protocol, kind: 'exclusao', status: 'pendente', customerPhone: '11988887777' });
    expect(req.summary).toMatchObject({ orders: 2, open: 0, totalCents: 2500 });

    const r = await withTenant(s.tenantId, tx => resolvePrivacyRequest(tx, s.storeId, s.who, req.id, 'confirmado por WhatsApp'));
    expect(r).toEqual({ kind: 'exclusao', affected: 2 });
    const rows = await withTenant(s.tenantId, tx => tx`
      SELECT o.id, o.customer_name, o.customer_phone, o.street, o.street_number, o.complement, o.reference, o.notes, o.total_cents,
        (SELECT string_agg(i.notes, '') FROM order_items i WHERE i.order_id = o.id) AS item_notes
      FROM orders o WHERE o.store_id = ${s.storeId} ORDER BY o.number`);
    for (const o of rows.filter(x => x.id !== other.orderId)) {
      expect(o).toMatchObject({ customer_name: REMOVED_NAME, customer_phone: REMOVED_PHONE, street: 'removido', street_number: '-', complement: null, reference: null, notes: '', item_notes: '', total_cents: 2500 });
    }
    expect(rows.find(x => x.id === other.orderId)).toMatchObject({ customer_name: 'Maria Cliente', customer_phone: '11955554444', street: 'Rua A' });

    // a própria solicitação também perde nome e telefone; a auditoria não guarda o telefone
    const [done] = await withTenant(s.tenantId, tx => listPrivacyRequests(tx, s.storeId));
    expect(done).toMatchObject({ status: 'atendido', customerName: REMOVED_NAME, customerPhone: REMOVED_PHONE, ordersAffected: 2, resolvedBy: 'Dono lgpd-apagar' });
    const logs = await withPlatform(tx => tx`SELECT action, metadata::text AS m FROM audit_logs WHERE target_id = ${req.id} ORDER BY id`);
    expect(logs.map(l => l.action)).toEqual(['privacidade.solicitada', 'privacidade.dados_apagados']);
    expect(logs.some(l => l.m.includes('98888'))).toBe(false);
    // não dá para resolver duas vezes
    await expect(withTenant(s.tenantId, tx => resolvePrivacyRequest(tx, s.storeId, s.who, req.id, ''))).rejects.toThrow('já foi resolvida');
  });

  it('não apaga enquanto houver pedido em andamento; acesso e recusa só registram', async () => {
    const s = await shop('lgpd-andamento');
    await place(s);
    await ask(s, 'exclusao');
    const [req] = await withTenant(s.tenantId, tx => listPrivacyRequests(tx, s.storeId));
    expect(req.summary!.open).toBe(1);
    await expect(withTenant(s.tenantId, tx => resolvePrivacyRequest(tx, s.storeId, s.who, req.id, ''))).rejects.toThrow('pedido em andamento');
    await expect(withTenant(s.tenantId, tx => refusePrivacyRequest(tx, s.storeId, s.who, req.id, 'ok'))).rejects.toThrow('motivo');
    await withTenant(s.tenantId, tx => refusePrivacyRequest(tx, s.storeId, s.who, req.id, 'Não consegui confirmar o telefone.'));

    await ask(s, 'acesso');
    const pending = (await withTenant(s.tenantId, tx => listPrivacyRequests(tx, s.storeId))).find(x => x.status === 'pendente')!;
    expect(pending.kind).toBe('acesso');
    expect(await withTenant(s.tenantId, tx => resolvePrivacyRequest(tx, s.storeId, s.who, pending.id, ''))).toEqual({ kind: 'acesso', affected: 0 });
    const [o] = await withTenant(s.tenantId, tx => tx`SELECT customer_name FROM orders WHERE store_id = ${s.storeId}`);
    expect(o.customer_name).toBe('Maria Cliente');
  });

  it('formulário só para loja publicada (não demonstração), com limite por telefone', async () => {
    const hidden = await shop('lgpd-oculta', { publish: false });
    await expect(ask(hidden, 'acesso')).rejects.toThrow('Loja não encontrada');
    expect(() => privacySchema.parse({ kind: 'acesso', name: 'Ana', phone: '0000000000' })).toThrow();
    const s = await shop('lgpd-limite');
    for (let i = 0; i < 3; i++) await ask(s, 'acesso');
    await expect(ask(s, 'acesso')).rejects.toThrow('Muitas tentativas');
  });

  it('isolamento: outra loja não vê nem resolve a solicitação', async () => {
    const a = await shop('lgpd-a');
    const b = await shop('lgpd-b');
    await ask(a, 'exclusao');
    const [req] = await withTenant(a.tenantId, tx => listPrivacyRequests(tx, a.storeId));
    // pelo tenant B, nem pedindo pela loja de A
    expect(await withTenant(b.tenantId, tx => listPrivacyRequests(tx, a.storeId))).toEqual([]);
    expect(await withTenant(b.tenantId, tx => tx`SELECT id FROM privacy_requests`)).toHaveLength(0);
    await expect(withTenant(b.tenantId, tx => resolvePrivacyRequest(tx, a.storeId, b.who, req.id, ''))).rejects.toThrow('não encontrada');
    await expect(withTenant(b.tenantId, tx => resolvePrivacyRequest(tx, b.storeId, b.who, req.id, ''))).rejects.toThrow('não encontrada');
    // e o banco recusa gravar solicitação de A estando no tenant B
    await expect(withTenant(b.tenantId, tx => tx`INSERT INTO privacy_requests (tenant_id, store_id, protocol, kind, customer_name, customer_phone)
      VALUES (${a.tenantId}, ${a.storeId}, 'ABCDEFGH', 'acesso', 'Fulano', '11999998888')`)).rejects.toThrow(/row-level security/);
  });
});
