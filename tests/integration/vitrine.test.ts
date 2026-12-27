import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { withPlatform, withTenant } from '@/server/db';
import { loadTenantAccess, requirePermission } from '@/server/authz/access';
import * as menu from '@/server/menu/service';
import * as ops from '@/server/stores/settings';
import { saveImage } from '@/server/media/storage';
import { loadStorefront } from '@/server/storefront/service';
import { fulfillmentSchema, hoursSchema } from '@/lib/store-validation';
import { isTimezone, timezoneFor, UFS } from '@/lib/hours';
import { optionGroupSchema, productSchema } from '@/lib/menu-validation';
import { addMember, newOwnerWithStore } from '../support/factory';

const fulfillment = (areas: unknown[], extra: Record<string, string> = {}) =>
  fulfillmentSchema.parse({ delivery: 'on', pickup: 'on', cash: 'on', card: 'on', pix: 'on', pickupEta: '20', areas: JSON.stringify(areas), ...extra });
const area = (name: string, fee = '5,00', extra: Record<string, unknown> = {}) => ({ name, fee, minOrder: '', eta: 40, active: true, ...extra });

async function setupStore(label: string) {
  const s = await newOwnerWithStore(label);
  const who: ops.Who = { tenantId: s.tenantId, userId: s.userId };
  const actor: menu.Actor = { ...who, canChangePrice: true };
  const ids = await withTenant(s.tenantId, async tx => {
    await ops.saveWeeklyHours(tx, s.storeId, who, 'America/Sao_Paulo', [0, 1, 2, 3, 4, 5, 6].map(weekday => ({ weekday, opens: '18:00', closes: '02:00' })));
    await ops.saveFulfillment(tx, s.storeId, who, fulfillment([area('Centro'), area('Vila Nova', '8,00')]));
    await ops.addSpecialDay(tx, s.storeId, who, { date: '2099-12-25', closed: true, opens: null, closes: null, note: 'Natal' });
    const jpg = await sharp({ create: { width: 900, height: 600, channels: 3, background: '#7c2d12' } }).jpeg().toBuffer();
    const coverId = await saveImage(tx, { tenantId: s.tenantId, storeId: s.storeId, userId: s.userId }, jpg, 'capa');
    await ops.setStoreImage(tx, s.storeId, who, 'capa', coverId);
    const cat = await menu.saveCategory(tx, s.storeId, actor, { name: 'Açaí', description: '', kind: 'normal', pizzaMaxFlavors: 2 });
    const hidden = await menu.saveCategory(tx, s.storeId, actor, { name: 'Oculta', description: '', kind: 'normal', pizzaMaxFlavors: 2 });
    await menu.setCategoryVisible(tx, s.storeId, hidden, false);
    const group = await menu.saveOptionGroup(tx, s.storeId, actor, optionGroupSchema.parse({ name: 'Coberturas', minChoices: 0, maxChoices: 3, items: [{ name: 'Granola', price: '2,00', available: 'on' }, { name: 'Leite em pó', price: '0' }] }));
    const p = (name: string, extra: Record<string, unknown> = {}) => productSchema.parse({ categoryId: cat, name, description: '', price: '20,00', sizes: [], groupIds: [group], available: 'on', ...extra });
    const ok = await menu.saveProduct(tx, s.storeId, actor, p('Açaí 500 ml'), null);
    const soldOut = await menu.saveProduct(tx, s.storeId, actor, p('Açaí 1 litro', { available: undefined }), null);
    const archived = await menu.saveProduct(tx, s.storeId, actor, p('Antigo'), null);
    await menu.setProductArchived(tx, s.storeId, actor, archived, true);
    await menu.saveProduct(tx, s.storeId, actor, productSchema.parse({ categoryId: hidden, name: 'Escondido', description: '', price: '1', sizes: [], groupIds: [], available: 'on' }), null);
    await tx`UPDATE stores SET is_published = true WHERE id = ${s.storeId}`;
    return { ok, soldOut, coverId };
  });
  return { ...s, who, actor, ...ids };
}

describe('vitrine: o que o cliente vê', () => {
  it('mostra só o que é público: sem tenant_id, sem itens ocultos ou arquivados', async () => {
    const a = await setupStore('vit-a');
    const store = await withPlatform(tx => loadStorefront(tx, a.slug, null, new Date('2026-12-11T23:00:00Z')));   // sexta 20:00 em SP
    expect(store).not.toBeNull();
    expect(JSON.stringify(store)).not.toContain(a.tenantId);
    expect(JSON.stringify(store)).not.toContain(a.userId);
    const names = store!.categories.flatMap(c => c.products.map(p => p.name));
    expect(names).toEqual(['Açaí 500 ml', 'Açaí 1 litro']);
    expect(store!.categories.map(c => c.name)).toEqual(['Açaí']);
    expect(store!.categories[0].products[1].available).toBe(false);
    // opção indisponível não aparece
    expect(store!.categories[0].products[0].groups[0].items.map(i => i.name)).toEqual(['Granola']);
    expect(store!.areas.map(a => a.name)).toEqual(['Centro', 'Vila Nova']);
    expect(store!.coverUrl).toMatch(/^\/midia\/[0-9a-f-]{36}-p\.webp$/);
    expect(store!.status?.state).toBe('aberta');
  });

  it('madrugada: aberta à 01:30 de sábado pelo turno de sexta; pausa tem prioridade', async () => {
    const a = await setupStore('vit-madrugada');
    const sat0130 = new Date('2026-12-12T04:30:00Z');
    expect((await withPlatform(tx => loadStorefront(tx, a.slug, null, sat0130)))!.status?.state).toBe('aberta');
    await withTenant(a.tenantId, tx => ops.setPause(tx, a.storeId, a.who, { minutes: 30 }));
    const paused = await withPlatform(tx => loadStorefront(tx, a.slug, null));
    expect(paused!.status?.state).toBe('pausada');
    await withTenant(a.tenantId, tx => ops.setPause(tx, a.storeId, a.who, { off: true }));
    expect((await withPlatform(tx => loadStorefront(tx, a.slug, null)))!.status?.state).not.toBe('pausada');
  });

  it('loja não publicada só aparece como prévia para a equipe dela', async () => {
    const a = await setupStore('vit-previa');
    const b = await newOwnerWithStore('vit-previa-b');
    await withTenant(a.tenantId, tx => tx`UPDATE stores SET is_published = false WHERE id = ${a.storeId}`);
    expect(await withPlatform(tx => loadStorefront(tx, a.slug, null))).toBeNull();
    expect(await withPlatform(tx => loadStorefront(tx, a.slug, b.userId))).toBeNull();
    expect((await withPlatform(tx => loadStorefront(tx, a.slug, a.userId)))!.preview).toBe(true);
  });
});

describe('horários, entrega e imagens: isolamento entre lojas', () => {
  it('loja B não lê datas especiais nem bairros de A', async () => {
    const a = await setupStore('vit-iso-a');
    const b = await newOwnerWithStore('vit-iso-b');
    for (const t of ['special_days', 'delivery_areas', 'business_hours'] as const) {
      const rows = await withTenant(b.tenantId, tx => tx`SELECT tenant_id FROM ${tx(t)}`);
      expect(rows.every(r => r.tenant_id === b.tenantId), t).toBe(true);
      const own = await withTenant(a.tenantId, tx => tx`SELECT count(*)::int AS n FROM ${tx(t)}`);
      expect(own[0].n, `${t} de A`).toBeGreaterThan(0);
    }
  });

  it('loja B não altera horários, bairros, datas, pausa nem imagens de A', async () => {
    const a = await setupStore('vit-iso-a2');
    const b = await newOwnerWithStore('vit-iso-b2');
    const bw: ops.Who = { tenantId: b.tenantId, userId: b.userId };
    const [special] = await withTenant(a.tenantId, tx => tx`SELECT id FROM special_days WHERE store_id = ${a.storeId}`);
    const [areaA] = await withTenant(a.tenantId, tx => tx`SELECT id FROM delivery_areas WHERE store_id = ${a.storeId} LIMIT 1`);
    await withTenant(b.tenantId, async tx => {
      await expect(ops.removeSpecialDay(tx, b.storeId, bw, special.id)).rejects.toThrow(/não encontrada/);
      await expect(ops.setStoreImage(tx, b.storeId, bw, 'logo', a.coverId)).rejects.toThrow(/Imagem inválida/);
      await expect(ops.saveFulfillment(tx, b.storeId, bw, fulfillment([{ ...area('Roubado'), id: areaA.id }]))).rejects.toThrow(/Bairro inválido/);
    });
    // Mesmo mirando a loja de A, o RLS não deixa B ver nem alterar.
    await withTenant(b.tenantId, async tx => expect(ops.setPause(tx, a.storeId, bw, { minutes: null })).rejects.toThrow(/não encontrada/));
    await withTenant(b.tenantId, async tx => expect(ops.saveWeeklyHours(tx, a.storeId, bw, 'America/Sao_Paulo', [])).rejects.toThrow(/não encontrada/));
    const [s] = await withTenant(a.tenantId, tx => tx`SELECT orders_paused, logo_image_id FROM stores WHERE id = ${a.storeId}`);
    expect(s).toMatchObject({ orders_paused: false, logo_image_id: null });
    expect((await withTenant(a.tenantId, tx => tx`SELECT count(*)::int AS n FROM business_hours WHERE store_id = ${a.storeId}`))[0].n).toBe(7);
  });

  it('banco barra logo de outro tenant e inserção direta em loja alheia', async () => {
    const a = await setupStore('vit-fk-a');
    const b = await newOwnerWithStore('vit-fk-b');
    await expect(withPlatform(tx => tx`UPDATE stores SET logo_image_id = ${a.coverId} WHERE id = ${b.storeId}`)).rejects.toThrow();
    await expect(withTenant(b.tenantId, tx => tx`INSERT INTO delivery_areas (tenant_id, store_id, name, fee_cents, eta_minutes) VALUES (${a.tenantId}, ${a.storeId}, 'x', 0, 30)`)).rejects.toThrow();
    await expect(withTenant(b.tenantId, tx => tx`INSERT INTO special_days (tenant_id, store_id, day) VALUES (${b.tenantId}, ${a.storeId}, '2099-01-01')`)).rejects.toThrow();
  });
});

describe('horários e entrega: regras', () => {
  it('recusa turnos encavalados, fuso inválido e data passada', async () => {
    const a = await newOwnerWithStore('vit-regras');
    const w: ops.Who = { tenantId: a.tenantId, userId: a.userId };
    await withTenant(a.tenantId, async tx => {
      await expect(ops.saveWeeklyHours(tx, a.storeId, w, 'America/Sao_Paulo', [{ weekday: 1, opens: '10:00', closes: '15:00' }, { weekday: 1, opens: '14:00', closes: '20:00' }])).rejects.toThrow(/encavalados/);
      await expect(ops.saveWeeklyHours(tx, a.storeId, w, 'Europe/Lisbon', [])).rejects.toThrow(/Fuso/);
      await expect(ops.addSpecialDay(tx, a.storeId, w, { date: '2020-01-01', closed: true, opens: null, closes: null, note: '' })).rejects.toThrow(/data futura/);
    });
    expect(() => hoursSchema.parse({ timezone: 'America/Sao_Paulo', shifts: '[{"weekday":9,"opens":"10:00","closes":"12:00"}]' })).toThrow();
    expect(() => hoursSchema.parse({ timezone: 'America/Sao_Paulo', state: 'XX', city: 'Lugar', shifts: '[]' })).toThrow(/estado/);
    expect(() => hoursSchema.parse({ timezone: 'America/Sao_Paulo', state: 'SP', city: '', shifts: '[]' })).toThrow(/cidade/);
    expect(hoursSchema.parse({ timezone: 'America/Sao_Paulo', state: 'sp', city: ' Campinas ', shifts: '[]' })).toMatchObject({ state: 'SP', city: 'Campinas' });
    expect([timezoneFor('SP', 'Campinas'), timezoneFor('TO', 'Palmas'), timezoneFor('MT', 'Cuiabá'), timezoneFor('AC', 'Rio Branco'),
      timezoneFor('AM', 'Manaus'), timezoneFor('AM', 'São Paulo de Olivença'), timezoneFor('PE', 'Recife'), timezoneFor('PE', 'Fernando de Noronha'), timezoneFor('DF', 'Brasília')])
      .toEqual(['America/Sao_Paulo', 'America/Araguaina', 'America/Cuiaba', 'America/Rio_Branco', 'America/Manaus', 'America/Eirunepe', 'America/Recife', 'America/Noronha', 'America/Sao_Paulo']);
    expect(UFS).toHaveLength(27);
    for (const [uf] of UFS) expect(isTimezone(timezoneFor(uf))).toBe(true);
  });

  it('entrega exige bairro ativo; pagamento exige uma forma; taxa alterada vai para a auditoria', async () => {
    const a = await newOwnerWithStore('vit-entrega');
    const w: ops.Who = { tenantId: a.tenantId, userId: a.userId };
    await withTenant(a.tenantId, async tx => {
      await expect(ops.saveFulfillment(tx, a.storeId, w, fulfillment([]))).rejects.toThrow(/pelo menos um bairro/);
      await expect(ops.saveFulfillment(tx, a.storeId, w, fulfillment([area('Centro')], { cash: '', card: '', pix: '' }))).rejects.toThrow(/forma de pagamento/);
      await expect(ops.saveFulfillment(tx, a.storeId, w, fulfillment([area('Centro'), area('centro')]))).rejects.toThrow(/mesmo nome/);
      await ops.saveFulfillment(tx, a.storeId, w, fulfillment([], { delivery: '' }));   // só retirada, sem bairro: ok
      await ops.saveFulfillment(tx, a.storeId, w, fulfillment([area('Centro', '5,00')]));
      const [c] = await tx`SELECT id FROM delivery_areas WHERE store_id = ${a.storeId} AND archived_at IS NULL`;
      await ops.saveFulfillment(tx, a.storeId, w, fulfillment([{ ...area('Centro', '7,50'), id: c.id }]));
      const [row] = await tx`SELECT fee_cents FROM delivery_areas WHERE id = ${c.id}`;
      expect(row.fee_cents).toBe(750);
      const [log] = await tx`SELECT metadata FROM audit_logs WHERE tenant_id = ${a.tenantId} AND action = 'loja.entrega_pagamento' ORDER BY id DESC LIMIT 1`;
      expect(log.metadata.taxas).toEqual([{ bairro: 'Centro', antes: 500, depois: 750 }]);
      // remover um bairro arquiva (não apaga) e libera o nome
      await ops.saveFulfillment(tx, a.storeId, w, fulfillment([area('Centro', '6,00')]));
      expect((await tx`SELECT count(*)::int AS n FROM delivery_areas WHERE store_id = ${a.storeId}`)[0].n).toBe(2);
    });
  });

  it('atendente pode pausar pedidos mas não mexe em horário e entrega', async () => {
    const a = await newOwnerWithStore('vit-perm');
    const attendant = await addMember(a.tenantId, 'atendente', 'vit-atendente');
    const access = await withPlatform(tx => loadTenantAccess(tx, attendant, a.tenantId));
    expect(() => requirePermission(access, 'pedidos.atualizar_status')).not.toThrow();
    expect(() => requirePermission(access, 'loja.configurar')).toThrow(/permissão/);
  });
});
