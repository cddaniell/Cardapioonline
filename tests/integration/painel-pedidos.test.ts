import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { withPlatform, withTenant } from '@/server/db';
import * as menu from '@/server/menu/service';
import * as ops from '@/server/stores/settings';
import * as admin from '@/server/orders/admin';
import { loadTrackedOrder, placeOrder } from '@/server/orders/checkout';
import { loadTenantAccess, requirePermission } from '@/server/authz/access';
import { checkoutSchema } from '@/lib/order-validation';
import { fulfillmentSchema } from '@/lib/store-validation';
import { productSchema } from '@/lib/menu-validation';
import type { OrderStatus } from '@/lib/order-status';
import { addMember, newOwnerWithStore } from '../support/factory';

process.env.APP_ENCRYPTION_KEY ??= 'chave-de-desenvolvimento-com-mais-de-32-caracteres';
const TZ = 'America/Sao_Paulo';

async function shop(label: string) {
  const s = await newOwnerWithStore(label);
  const who = { tenantId: s.tenantId, userId: s.userId };
  const ids = await withTenant(s.tenantId, async tx => {
    await ops.saveFulfillment(tx, s.storeId, who, fulfillmentSchema.parse({ delivery: 'on', pickup: 'on', cash: 'on', pix: 'on', pickupEta: '15',
      areas: JSON.stringify([{ name: 'Centro', fee: '5,00', minOrder: '', eta: 40, active: true }]) }));
    const [area] = await tx`SELECT id FROM delivery_areas WHERE store_id = ${s.storeId}`;
    const cat = await menu.saveCategory(tx, s.storeId, { ...who, canChangePrice: true }, { name: 'Lanches', description: '', kind: 'normal', pizzaMaxFlavors: 2 });
    const product = await menu.saveProduct(tx, s.storeId, { ...who, canChangePrice: true }, productSchema.parse({ categoryId: cat, name: 'X-Burguer', description: '', price: '20,00', sizes: [], groupIds: [], available: 'on' }), null);
    await tx`UPDATE stores SET is_published = true WHERE id = ${s.storeId}`;
    return { areaId: area.id as string, product };
  });
  return { ...s, who, ...ids };
}
type Shop = Awaited<ReturnType<typeof shop>>;

const place = (s: Shop, opts: { pickup?: boolean; qty?: number; phone?: string } = {}) => withPlatform(tx => placeOrder(tx, s.slug, checkoutSchema.parse({
  idempotencyKey: randomUUID(), expectedTotalCents: (opts.qty ?? 1) * 2000 + (opts.pickup ? 0 : 500),
  items: [{ productId: s.product, options: [], quantity: opts.qty ?? 1, notes: '' }],
  name: 'Maria Cliente', phone: opts.phone ?? '11988887777', fulfillment: opts.pickup ? 'retirada' : 'entrega', areaId: opts.pickup ? null : s.areaId,
  street: 'Rua A', streetNumber: '10', payment: 'pix', changeFor: '',
}), { ip: null }));

const move = (s: Shop, id: string, seen: OrderStatus, to: OrderStatus) => withTenant(s.tenantId, tx => admin.changeStatus(tx, s.storeId, s.who, id, seen, to));

describe('painel de pedidos', () => {
  it('leva o pedido de entrega até concluído, com histórico de quem mudou e auditoria', async () => {
    const s = await shop('painel-ok');
    const { orderId } = await place(s);
    await move(s, orderId, 'novo', 'confirmado');
    await move(s, orderId, 'confirmado', 'em_preparo');
    await move(s, orderId, 'em_preparo', 'saiu_entrega');
    await move(s, orderId, 'saiu_entrega', 'concluido');
    const o = await withTenant(s.tenantId, tx => admin.loadStoreOrder(tx, s.storeId, orderId));
    expect(o!.status).toBe('concluido');
    expect(o!.log.map(h => [h.to, h.by])).toEqual([
      ['novo', null], ['confirmado', 'Dono painel-ok'], ['em_preparo', 'Dono painel-ok'], ['saiu_entrega', 'Dono painel-ok'], ['concluido', 'Dono painel-ok'],
    ]);
    const logs = await withPlatform(tx => tx`SELECT action, metadata FROM audit_logs WHERE tenant_id = ${s.tenantId} AND target_id = ${orderId} ORDER BY id`);
    expect(logs.map(l => l.metadata.para)).toEqual(['confirmado', 'em_preparo', 'saiu_entrega', 'concluido']);
    // o cliente vê a situação real no acompanhamento
    expect((await withPlatform(tx => loadTrackedOrder(tx, orderId)))!.status).toBe('concluido');
  });

  it('recusa pular etapas, caminho errado para retirada e mexer em pedido finalizado', async () => {
    const s = await shop('painel-regra');
    const { orderId } = await place(s, { pickup: true });
    await expect(move(s, orderId, 'novo', 'em_preparo')).rejects.toThrow('não é permitido');
    await move(s, orderId, 'novo', 'confirmado');
    await move(s, orderId, 'confirmado', 'em_preparo');
    await expect(move(s, orderId, 'em_preparo', 'saiu_entrega')).rejects.toThrow('não é permitido');
    await move(s, orderId, 'em_preparo', 'pronto_retirada');
    await move(s, orderId, 'pronto_retirada', 'concluido');
    await expect(withTenant(s.tenantId, tx => admin.cancelOrder(tx, s.storeId, s.who, orderId, 'concluido', 'tarde demais'))).rejects.toThrow('já foi finalizado');
  });

  it('recusa quando outra pessoa já mudou o pedido (tela desatualizada)', async () => {
    const s = await shop('painel-corrida');
    const { orderId } = await place(s);
    await move(s, orderId, 'novo', 'confirmado');
    await expect(move(s, orderId, 'novo', 'confirmado')).rejects.toThrow('mudou enquanto você olhava');
    const [{ n }] = await withTenant(s.tenantId, tx => tx`SELECT count(*)::int AS n FROM order_status_history WHERE order_id = ${orderId}`);
    expect(n).toBe(2);
  });

  it('cancela com motivo; o cliente vê o motivo e o cancelado sai das vendas', async () => {
    const s = await shop('painel-cancela');
    const a = await place(s, { qty: 2 });
    const b = await place(s, { qty: 1, phone: '11977776666' });
    await withTenant(s.tenantId, tx => admin.cancelOrder(tx, s.storeId, s.who, b.orderId, 'novo', 'Acabou o pão'));
    const tracked = await withPlatform(tx => loadTrackedOrder(tx, b.orderId));
    expect(tracked).toMatchObject({ status: 'cancelado', cancelReason: 'Acabou o pão' });
    const sum = await withTenant(s.tenantId, tx => admin.daySummary(tx, s.storeId, TZ, new Date()));
    expect(sum).toMatchObject({ orders: 1, totalCents: 4500, averageCents: 4500, canceled: 1, top: [{ name: 'X-Burguer', qty: 2 }] });
    const open = await withTenant(s.tenantId, tx => admin.listOrders(tx, s.storeId, 'abertos', TZ, new Date()));
    expect(open.map(o => o.id)).toEqual([a.orderId]);
    const finished = await withTenant(s.tenantId, tx => admin.listOrders(tx, s.storeId, 'finalizados', TZ, new Date()));
    expect(finished.map(o => o.id)).toEqual([b.orderId]);
    const [audit] = await withPlatform(tx => tx`SELECT metadata FROM audit_logs WHERE action = 'pedido.cancelado' AND target_id = ${b.orderId}`);
    expect(JSON.stringify(audit.metadata)).not.toContain('pão'); // sem texto livre na auditoria
  });

  it('pedido parado: aparece no aviso depois de 10 minutos sem confirmar', async () => {
    const s = await shop('painel-parado');
    const { orderId, number } = await place(s);
    const now = new Date();
    expect(await withTenant(s.tenantId, tx => admin.pulse(tx, s.storeId, now))).toEqual({ novos: 1, parados: 0, ultimo: number, chegadas: 1 });
    const later = new Date(now.getTime() + 11 * 60_000);
    expect(await withTenant(s.tenantId, tx => admin.pulse(tx, s.storeId, later))).toEqual({ novos: 1, parados: 1, ultimo: number, chegadas: 1 });
    await move(s, orderId, 'novo', 'confirmado');
    expect(await withTenant(s.tenantId, tx => admin.pulse(tx, s.storeId, later))).toMatchObject({ novos: 0, parados: 0 });
  });

  it('uma loja não vê nem mexe nos pedidos de outra', async () => {
    const a = await shop('painel-iso-a');
    const b = await shop('painel-iso-b');
    const { orderId } = await place(a);
    // B tentando com o próprio store_id e com o store_id de A: o pedido não existe para B
    expect(await withTenant(b.tenantId, tx => admin.loadStoreOrder(tx, b.storeId, orderId))).toBeNull();
    expect(await withTenant(b.tenantId, tx => admin.loadStoreOrder(tx, a.storeId, orderId))).toBeNull();
    await expect(withTenant(b.tenantId, tx => admin.changeStatus(tx, a.storeId, b.who, orderId, 'novo', 'confirmado'))).rejects.toThrow('não encontrado');
    await expect(withTenant(b.tenantId, tx => admin.cancelOrder(tx, b.storeId, b.who, orderId, 'novo', 'golpe'))).rejects.toThrow('não encontrado');
    expect(await withTenant(b.tenantId, tx => admin.listOrders(tx, a.storeId, 'abertos', TZ, new Date()))).toEqual([]);
    expect(await withTenant(b.tenantId, tx => admin.pulse(tx, a.storeId, new Date()))).toEqual({ novos: 0, parados: 0, ultimo: 0, chegadas: 0 });
    expect((await withTenant(a.tenantId, tx => admin.loadStoreOrder(tx, a.storeId, orderId)))!.status).toBe('novo');
  });

  it('atendente muda a situação mas não cancela; cozinha só vê', async () => {
    const s = await shop('painel-papel');
    const att = await addMember(s.tenantId, 'atendente', 'att');
    const cook = await addMember(s.tenantId, 'cozinha', 'coz');
    const access = (u: string) => withPlatform(tx => loadTenantAccess(tx, u, s.tenantId));
    const a = await access(att);
    requirePermission(a, 'pedidos.atualizar_status');
    expect(() => requirePermission(a, 'pedidos.cancelar')).toThrow();
    const c = await access(cook);
    requirePermission(c, 'pedidos.visualizar');
    expect(() => requirePermission(c, 'pedidos.atualizar_status')).toThrow();
  });

  it('tempo de espera e limites do dia no fuso da loja', () => {
    const t = new Date('2026-12-10T12:00:00Z');
    expect(admin.waitingLabel(t, new Date(t.getTime() + 30_000))).toBe('agora');
    expect(admin.waitingLabel(t, new Date(t.getTime() + 5 * 60_000))).toBe('há 5 min');
    expect(admin.waitingLabel(t, new Date(t.getTime() + 80 * 60_000))).toBe('há 1 h 20 min');
    // 01:30 UTC do dia 11 ainda é dia 10 em São Paulo (UTC-3)
    const { start, end } = admin.dayBounds(new Date('2026-12-11T01:30:00Z'), TZ);
    expect([start.toISOString(), end.toISOString()]).toEqual(['2026-12-10T03:00:00.000Z', '2026-12-11T03:00:00.000Z']);
  });
});
