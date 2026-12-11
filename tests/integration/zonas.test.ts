import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { withPlatform, withTenant } from '@/server/db';
import * as ops from '@/server/stores/settings';
import { placeOrder } from '@/server/orders/checkout';
import { loadStorefront } from '@/server/storefront/service';
import { checkoutSchema } from '@/lib/order-validation';
import { fulfillmentSchema } from '@/lib/store-validation';
import { zoneSchema } from '@/lib/zone-validation';
import { distanceM, findZone, pointInPolygon } from '@/lib/zones';
import { newOwnerWithStore } from '../support/factory';

process.env.APP_ENCRYPTION_KEY ??= 'chave-de-desenvolvimento-com-mais-de-32-caracteres';

// Loja na Praça da Sé (SP). Quadrado de ~2 km em volta e um quadrado menor (~600 m) no meio.
const LOJA = { lat: -23.5503, lng: -46.6339 };
const square = (c: { lat: number; lng: number }, d: number): [number, number][] => [[c.lat - d, c.lng - d], [c.lat - d, c.lng + d], [c.lat + d, c.lng + d], [c.lat + d, c.lng - d]];
const GRANDE = square(LOJA, 0.01);
const PEQUENO = square(LOJA, 0.003);
const PERTO = { lat: LOJA.lat + 0.001, lng: LOJA.lng + 0.001 };   // dentro dos dois
const MEIO = { lat: LOJA.lat + 0.007, lng: LOJA.lng };            // só no grande (~780 m)
const LONGE = { lat: LOJA.lat + 0.05, lng: LOJA.lng };            // fora (~5,5 km)

async function shop(label: string, withLocation = true) {
  const s = await newOwnerWithStore(label, { starterMenu: true });
  await withPlatform(tx => tx`UPDATE stores SET is_published = true WHERE id = ${s.storeId}`);
  const who = { tenantId: s.tenantId, userId: s.userId };
  if (withLocation) await withTenant(s.tenantId, tx => ops.saveStoreLocation(tx, s.storeId, who, LOJA));
  const [b] = await withTenant(s.tenantId, tx => tx`SELECT id FROM products WHERE store_id = ${s.storeId} AND name = 'X-Burguer'`);
  return { ...s, who, burger: b.id as string };
}
type Shop = Awaited<ReturnType<typeof shop>>;

const zone = (o: Record<string, unknown>) => zoneSchema.parse({ eta: '40', fee: '5,00', active: 'on', color: '#2563eb', ...o });
const addZone = (s: Shop, o: Record<string, unknown>) => withTenant(s.tenantId, tx => ops.saveZone(tx, s.storeId, s.who, zone(o)));

const order = (s: Shop, o: { location?: unknown; areaId?: string | null; expected: number }) => checkoutSchema.parse({
  idempotencyKey: randomUUID(), expectedTotalCents: o.expected, items: [{ productId: s.burger, options: [], quantity: 1 }],
  name: 'Ana Cliente', phone: '11977776666', fulfillment: 'entrega', areaId: o.areaId ?? null,
  street: 'Rua Direita', streetNumber: '10', complement: '', reference: '', payment: 'dinheiro', changeFor: '', notes: '', location: o.location,
});

describe('geometria das zonas', () => {
  it('ponto dentro e fora do polígono, distância e zona mais específica', () => {
    expect(pointInPolygon(PERTO, GRANDE)).toBe(true);
    expect(pointInPolygon(LONGE, GRANDE)).toBe(false);
    expect(Math.round(distanceM(LOJA, LONGE) / 100)).toBe(56); // ~5,6 km
    const zs = [
      { id: 'g', zone: { kind: 'poligono' as const, polygon: GRANDE } },
      { id: 'p', zone: { kind: 'poligono' as const, polygon: PEQUENO } },
      { id: 'r', zone: { kind: 'raio' as const, radiusM: 8000 } },
    ];
    expect(findZone(zs, PERTO, LOJA)?.id).toBe('p');
    expect(findZone(zs, MEIO, LOJA)?.id).toBe('g');
    expect(findZone(zs, LONGE, LOJA)?.id).toBe('r');
    expect(findZone(zs, { lat: LOJA.lat + 0.2, lng: LOJA.lng }, LOJA)).toBeNull();
  });

  it('validação: desenho com menos de 3 pontos, área minúscula e raio fora da faixa', () => {
    expect(() => zone({ name: 'X', kind: 'poligono', polygon: JSON.stringify(GRANDE.slice(0, 2)) })).toThrow(/pelo menos 3 pontos/);
    expect(() => zone({ name: 'X', kind: 'poligono', polygon: JSON.stringify(square(LOJA, 0.0001)) })).toThrow(/pequena demais/);
    expect(() => zone({ name: 'X', kind: 'raio', radiusKm: '80' })).toThrow(/Raio entre/);
    expect(zone({ name: 'X', kind: 'raio', radiusKm: '2,5' })).toMatchObject({ radiusM: 2500, polygon: null });
  });
});

describe('entrega por zona no mapa', () => {
  it('o cliente marca o ponto e a taxa sai da zona (a menor que contém o ponto); fora da área não fecha', async () => {
    const s = await shop('zonas-pedido');
    const grande = await addZone(s, { name: 'Anel', kind: 'poligono', polygon: JSON.stringify(GRANDE), fee: '9,00', eta: '50' });
    const centro = await addZone(s, { name: 'Sé', kind: 'poligono', polygon: JSON.stringify(PEQUENO), fee: '3,00', eta: '25' });
    await withTenant(s.tenantId, tx => ops.setDeliveryMode(tx, s.storeId, s.who, 'mapa'));

    const pub = (await withPlatform(tx => loadStorefront(tx, s.slug)))!;
    expect(pub.deliveryMode).toBe('mapa');
    expect(pub.areas.map(a => [a.name, a.zone?.kind]).sort()).toEqual([['Anel', 'poligono'], ['Sé', 'poligono']]); // o bairro Centro inicial não aparece

    const perto = await withPlatform(tx => placeOrder(tx, s.slug, order(s, { location: PERTO, expected: 2500 + 300 }), { ip: null }));
    // o bairro enviado pelo navegador não vale: o servidor usa o ponto
    const meio = await withPlatform(tx => placeOrder(tx, s.slug, order(s, { location: MEIO, areaId: centro, expected: 2500 + 900 }), { ip: null }));
    const rows = await withPlatform(tx => tx`SELECT id, delivery_area_id, area_name, delivery_fee_cents, eta_minutes FROM orders WHERE id IN ${tx([perto.orderId, meio.orderId])}`);
    const by = Object.fromEntries(rows.map(r => [r.id, r]));
    expect(by[perto.orderId]).toMatchObject({ delivery_area_id: centro, area_name: 'Sé', delivery_fee_cents: 300, eta_minutes: 25 });
    expect(by[meio.orderId]).toMatchObject({ delivery_area_id: grande, area_name: 'Anel', delivery_fee_cents: 900, eta_minutes: 50 });

    await expect(withPlatform(tx => placeOrder(tx, s.slug, order(s, { location: LONGE, expected: 2500 }), { ip: null }))).rejects.toThrow(/fora da área de entrega/);
    await expect(withPlatform(tx => placeOrder(tx, s.slug, order(s, { areaId: centro, expected: 2800 }), { ip: null }))).rejects.toThrow(/Marque no mapa/);
  });

  it('raio a partir da loja: precisa da localização da loja, e ela não pode ser tirada depois', async () => {
    const sem = await shop('zonas-sem-local', false);
    await expect(addZone(sem, { name: 'Até 3 km', kind: 'raio', radiusKm: '3' })).rejects.toThrow(/localização da loja/);
    const s = await shop('zonas-raio');
    await addZone(s, { name: 'Até 3 km', kind: 'raio', radiusKm: '3', fee: '4,00' });
    await withTenant(s.tenantId, tx => ops.setDeliveryMode(tx, s.storeId, s.who, 'mapa'));
    const r = await withPlatform(tx => placeOrder(tx, s.slug, order(s, { location: MEIO, expected: 2900 }), { ip: null }));
    expect(r.created).toBe(true);
    await expect(withTenant(s.tenantId, tx => ops.saveStoreLocation(tx, s.storeId, s.who, null))).rejects.toThrow(/raio/);
  });

  it('não liga o modo mapa sem zona, nem apaga ou desliga a última zona ativa', async () => {
    const s = await shop('zonas-regras');
    await expect(withTenant(s.tenantId, tx => ops.setDeliveryMode(tx, s.storeId, s.who, 'mapa'))).rejects.toThrow(/pelo menos uma zona/);
    const id = await addZone(s, { name: 'Única', kind: 'poligono', polygon: JSON.stringify(GRANDE) });
    await withTenant(s.tenantId, tx => ops.setDeliveryMode(tx, s.storeId, s.who, 'mapa'));
    await expect(withTenant(s.tenantId, tx => ops.archiveZone(tx, s.storeId, s.who, id))).rejects.toThrow(/única zona ativa/);
    await expect(addZone(s, { id, name: 'Única', kind: 'poligono', polygon: JSON.stringify(GRANDE), active: undefined })).rejects.toThrow(/única zona ativa/);
    // nome repetido com um bairro
    await expect(addZone(s, { name: 'centro', kind: 'raio', radiusKm: '1' })).rejects.toThrow(/Já existe/);
    // voltar para bairros funciona (o bairro inicial continua lá)
    await withTenant(s.tenantId, tx => ops.setDeliveryMode(tx, s.storeId, s.who, 'bairros'));
    const pub = (await withPlatform(tx => loadStorefront(tx, s.slug)))!;
    expect(pub.areas.map(a => a.name)).toEqual(['Centro']);
  });

  it('salvar a lista de bairros não mexe nas zonas', async () => {
    const s = await shop('zonas-bairros');
    await addZone(s, { name: 'Zona Sul', kind: 'poligono', polygon: JSON.stringify(GRANDE) });
    const areas = await withTenant(s.tenantId, tx => ops.listAreas(tx, s.storeId));
    expect(areas.map(a => a.name)).toEqual(['Centro']);
    const d = fulfillmentSchema.parse({ delivery: 'on', pickup: 'on', pickupEta: '20', cash: 'on', card: 'on', pix: 'on',
      areas: JSON.stringify([{ name: 'Vila Nova', fee: '6,00', minOrder: '', eta: '30', active: true }]) });
    await withTenant(s.tenantId, tx => ops.saveFulfillment(tx, s.storeId, s.who, d));
    const zones = await withTenant(s.tenantId, tx => ops.listZones(tx, s.storeId));
    expect(zones.map(z => z.name)).toEqual(['Zona Sul']);
    expect((await withTenant(s.tenantId, tx => ops.listAreas(tx, s.storeId))).map(a => a.name)).toEqual(['Vila Nova']);
  });

  it('uma loja não edita nem apaga zona de outra', async () => {
    const A = await shop('zonas-a');
    const B = await shop('zonas-b');
    const za = await addZone(A, { name: 'Zona A', kind: 'poligono', polygon: JSON.stringify(GRANDE) });
    await expect(withTenant(B.tenantId, tx => ops.saveZone(tx, B.storeId, B.who, zone({ id: za, name: 'Invasão', kind: 'raio', radiusKm: '1' })))).rejects.toThrow(/não encontrada/);
    await expect(withTenant(B.tenantId, tx => ops.archiveZone(tx, B.storeId, B.who, za))).rejects.toThrow(/não encontrada/);
    expect((await withTenant(B.tenantId, tx => ops.listZones(tx, B.storeId))).length).toBe(0);
    const [still] = await withTenant(A.tenantId, tx => ops.listZones(tx, A.storeId));
    expect(still).toMatchObject({ name: 'Zona A', is_active: true });
  });
});
