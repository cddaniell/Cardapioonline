import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { withPlatform, withTenant } from '@/server/db';
import * as menu from '@/server/menu/service';
import * as ops from '@/server/stores/settings';
import * as admin from '@/server/orders/admin';
import { loadTrackedOrder, placeOrder } from '@/server/orders/checkout';
import { loadStorefront } from '@/server/storefront/service';
import { deliveriesToday, listActiveDeliveries } from '@/server/deliveries/service';
import { STARTER_AREA, STARTER_COMBO, STARTER_MENU } from '@/server/tenants/service';
import { checkoutSchema } from '@/lib/order-validation';
import { orderMessage } from '@/lib/order-message';
import { listPrivacyRequests, resolvePrivacyRequest, submitPrivacyRequest } from '@/server/privacy/requests';
import { privacySchema } from '@/lib/privacy';
import { newOwnerWithStore } from '../support/factory';

process.env.APP_ENCRYPTION_KEY ??= 'chave-de-desenvolvimento-com-mais-de-32-caracteres';
const TZ = 'America/Sao_Paulo';

/** Loja criada como no cadastro de verdade: já vem com o cardápio e o setor iniciais. */
async function starterShop(label: string) {
  const s = await newOwnerWithStore(label, { starterMenu: true });
  await withPlatform(tx => tx`UPDATE stores SET is_published = true WHERE id = ${s.storeId}`);
  const who = { tenantId: s.tenantId, userId: s.userId };
  const ids = await withTenant(s.tenantId, async tx => {
    const [burger] = await tx`SELECT id FROM products WHERE store_id = ${s.storeId} AND name = 'X-Burguer'`;
    const [area] = await tx`SELECT id FROM delivery_areas WHERE store_id = ${s.storeId}`;
    return { burger: burger.id as string, areaId: area.id as string };
  });
  return { ...s, who, ...ids };
}
type Shop = Awaited<ReturnType<typeof starterShop>>;

const order = (s: Shop, o: { pickup?: boolean; location?: unknown } = {}) => checkoutSchema.parse({
  idempotencyKey: randomUUID(), expectedTotalCents: 2500 + (o.pickup ? 0 : 500),
  items: [{ productId: s.burger, options: [], quantity: 1 }],
  name: 'Ana Cliente', phone: '11977776666', fulfillment: o.pickup ? 'retirada' : 'entrega', areaId: o.pickup ? null : s.areaId,
  street: 'Rua das Flores', streetNumber: '45', complement: '', reference: 'portão azul', payment: 'dinheiro', changeFor: '50,00', notes: '',
  location: o.location,
});

describe('cardápio inicial de toda loja nova', () => {
  it('vem com um lanche em Lanches, uma bebida em Bebidas, um combo em Combos e o setor Centro, prontos para vender', async () => {
    const s = await starterShop('inicial');
    const cats = await withTenant(s.tenantId, tx => menu.listCategories(tx, s.storeId));
    expect(cats.map(c => c.name)).toEqual(['Lanches', 'Bebidas', 'Combos']);
    const prods = await withTenant(s.tenantId, tx => menu.listProducts(tx, s.storeId));
    expect(prods.map(p => [cats.find(c => c.id === p.category_id)!.name, p.name, p.price_cents, p.is_available]).sort())
      .toEqual([...STARTER_MENU.map(m => [m.category, m.product, m.priceCents, true]), [STARTER_COMBO.category, STARTER_COMBO.name, STARTER_COMBO.priceCents, true]].sort());
    const areas = await withTenant(s.tenantId, tx => ops.listAreas(tx, s.storeId));
    expect(areas.map(a => [a.name, a.fee_cents, a.eta_minutes, a.is_active])).toEqual([[STARTER_AREA.name, STARTER_AREA.feeCents, STARTER_AREA.etaMinutes, true]]);
    // a vitrine mostra as três categorias e o setor
    const pub = await withPlatform(tx => loadStorefront(tx, s.slug));
    expect(pub!.categories.map(c => [c.name, c.products.map(p => p.name)])).toEqual([['Lanches', ['X-Burguer']], ['Bebidas', ['Refrigerante lata 350 ml']], ['Combos', ['Combo X-Burguer']]]);
    expect(pub!.areas.map(a => [a.name, a.feeCents])).toEqual([['Centro', 500]]);
  });

  it('o dono pode editar ou apagar os exemplos como qualquer produto', async () => {
    const s = await starterShop('inicial-edit');
    await withTenant(s.tenantId, tx => menu.setProductArchived(tx, s.storeId, { ...s.who, canChangePrice: true }, s.burger, true));
    const prods = await withTenant(s.tenantId, tx => menu.listProducts(tx, s.storeId));
    expect(prods.map(p => p.name).sort()).toEqual(['Combo X-Burguer', 'Refrigerante lata 350 ml']);
  });
});

describe('localização no mapa', () => {
  it('o cliente marca o ponto da entrega: fica no pedido, no painel, nas entregas e na mensagem do WhatsApp', async () => {
    const s = await starterShop('mapa');
    const r = await withPlatform(tx => placeOrder(tx, s.slug, order(s, { location: { lat: -23.5505199, lng: -46.6333094 } }), { ip: null }));
    const o = await withPlatform(tx => loadTrackedOrder(tx, r.orderId));
    expect(o!.location).toEqual({ lat: -23.55052, lng: -46.633309 });
    const panel = await withTenant(s.tenantId, tx => admin.loadStoreOrder(tx, s.storeId, r.orderId));
    expect(panel!.location).toEqual({ lat: -23.55052, lng: -46.633309 });
    const msg = orderMessage({ ...o!, storeName: o!.store.name, trackUrl: 'https://x/pedido/t' });
    expect(msg).toContain('Localização no mapa: https://www.google.com/maps/search/?api=1&query=-23.55052,-46.633309');

    const list = await withTenant(s.tenantId, tx => listActiveDeliveries(tx, s.storeId));
    expect(list.map(d => [d.number, d.areaName, d.address, d.location?.lat, d.changeForCents])).toEqual([[r.number, 'Centro', 'Rua das Flores, 45', -23.55052, 5000]]);
    const today = await withTenant(s.tenantId, tx => deliveriesToday(tx, s.storeId, TZ, new Date()));
    expect(today).toEqual({ byArea: [{ area: 'Centro', qty: 1, fees: 500 }], total: 1, feesCents: 500 });
  });

  it('sem marcar no mapa o pedido funciona igual; na retirada o ponto é ignorado', async () => {
    const s = await starterShop('mapa-opcional');
    const a = await withPlatform(tx => placeOrder(tx, s.slug, order(s), { ip: null }));
    const b = await withPlatform(tx => placeOrder(tx, s.slug, order(s, { pickup: true, location: { lat: -10, lng: -40 } }), { ip: null }));
    const rows = await withTenant(s.tenantId, tx => tx`SELECT id, customer_lat, customer_lng FROM orders WHERE store_id = ${s.storeId}`);
    expect(rows.find(x => x.id === a.orderId)).toMatchObject({ customer_lat: null, customer_lng: null });
    expect(rows.find(x => x.id === b.orderId)).toMatchObject({ customer_lat: null, customer_lng: null });
    // retirada não aparece em Entregas
    const list = await withTenant(s.tenantId, tx => listActiveDeliveries(tx, s.storeId));
    expect(list.map(d => d.id)).toEqual([a.orderId]);
  });

  it('coordenada fora do mapa é recusada, e o banco também barra ponto pela metade', async () => {
    const s = await starterShop('mapa-invalido');
    expect(() => order(s, { location: { lat: 200, lng: -46 } })).toThrow();
    const r = await withPlatform(tx => placeOrder(tx, s.slug, order(s), { ip: null }));
    await expect(withTenant(s.tenantId, tx => tx`UPDATE orders SET customer_lat = -23 WHERE id = ${r.orderId}`)).rejects.toThrow(/orders_localizacao_completa/);
  });

  it('a loja marca a própria localização: aparece na vitrine e pode ser removida', async () => {
    const s = await starterShop('mapa-loja');
    await withTenant(s.tenantId, tx => ops.saveStoreLocation(tx, s.storeId, s.who, { lat: -22.9068, lng: -43.1729 }));
    expect(await withTenant(s.tenantId, tx => ops.loadStoreLocation(tx, s.storeId))).toEqual({ lat: -22.9068, lng: -43.1729 });
    expect((await withPlatform(tx => loadStorefront(tx, s.slug)))!.location).toEqual({ lat: -22.9068, lng: -43.1729 });
    await withTenant(s.tenantId, tx => ops.saveStoreLocation(tx, s.storeId, s.who, null));
    expect((await withPlatform(tx => loadStorefront(tx, s.slug)))!.location).toBeNull();
  });
});

describe('LGPD', () => {
  it('apagar os dados do cliente apaga também o ponto marcado no mapa', async () => {
    const s = await starterShop('mapa-lgpd');
    const r = await withPlatform(tx => placeOrder(tx, s.slug, order(s, { location: { lat: -23.5, lng: -46.6 } }), { ip: null }));
    await withTenant(s.tenantId, tx => admin.cancelOrder(tx, s.storeId, s.who, r.orderId, 'novo', 'cliente desistiu'));
    await withPlatform(tx => submitPrivacyRequest(tx, s.slug, privacySchema.parse({ kind: 'exclusao', name: 'Ana Cliente', phone: '11977776666', message: '' }), { ip: null }));
    const [req] = await withTenant(s.tenantId, tx => listPrivacyRequests(tx, s.storeId));
    await withTenant(s.tenantId, tx => resolvePrivacyRequest(tx, s.storeId, s.who, req.id, 'confirmado'));
    const [o] = await withTenant(s.tenantId, tx => tx`SELECT customer_lat, customer_lng FROM orders WHERE id = ${r.orderId}`);
    expect(o).toEqual({ customer_lat: null, customer_lng: null });
  });
});

describe('isolamento entre lojas', () => {
  it('uma loja não vê as entregas nem muda a localização de outra', async () => {
    const A = await starterShop('entregas-a');
    const B = await starterShop('entregas-b');
    await withPlatform(tx => placeOrder(tx, A.slug, order(A), { ip: null }));
    expect(await withTenant(B.tenantId, tx => listActiveDeliveries(tx, A.storeId))).toEqual([]);
    expect((await withTenant(B.tenantId, tx => deliveriesToday(tx, A.storeId, TZ, new Date()))).total).toBe(0);
    await expect(withTenant(B.tenantId, tx => ops.saveStoreLocation(tx, A.storeId, B.who, { lat: 1, lng: 1 }))).rejects.toThrow(/não encontrada/);
    expect(await withTenant(A.tenantId, tx => ops.loadStoreLocation(tx, A.storeId))).toBeNull();
  });
});
