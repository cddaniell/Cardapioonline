import { describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { withPlatform, withTenant } from '@/server/db';
import * as menu from '@/server/menu/service';
import * as ops from '@/server/stores/settings';
import * as admin from '@/server/orders/admin';
import * as fees from '@/server/billing/fees';
import { saveProfile, setTenantBilling, type ProfileInput } from '@/server/billing/service';
import { placeOrder } from '@/server/orders/checkout';
import { checkoutSchema } from '@/lib/order-validation';
import { fulfillmentSchema } from '@/lib/store-validation';
import { productSchema } from '@/lib/menu-validation';
import { monthOf } from '@/lib/billing';
import { createCoupon, couponDiscount } from '@/server/marketing/coupons';
import { confirmMarketingChoice, listCampaigns, marketingRequestForOrder, optOutByOrder, writeCampaign } from '@/server/marketing/service';
import { creditCompletedOrder, orderPoints, reverseOrderPoints, saveLoyalty } from '@/server/loyalty/service';
import { newOwnerWithStore } from '../support/factory';

process.env.APP_ENCRYPTION_KEY ??= 'chave-de-desenvolvimento-com-mais-de-32-caracteres';
const TZ = 'America/Sao_Paulo';

async function newAdmin() {
  const s = await newOwnerWithStore('adm');
  await withPlatform(tx => tx`UPDATE users SET platform_role = 'superadmin' WHERE id = ${s.userId}`);
  return { userId: s.userId };
}

async function profile(adminId: string, p: Partial<ProfileInput> = {}) {
  return withPlatform(tx => saveProfile(tx, adminId, { name: `Perfil ${randomUUID().slice(0, 8)}`, description: '', mode: 'fixo', base: 'subtotal', rateBps: 500, tiers: [], minFeeCents: null, maxFeeCents: null, monthlyCapCents: null, ...p }));
}

/** Loja com um produto de R$ 40,00 (ou o preço dado), entrega de R$ 5,00 e perfil de taxa próprio. */
async function shop(label: string, adminId: string, priceCents = 4000, p: Partial<ProfileInput> = {}) {
  const s = await newOwnerWithStore(label);
  const who = { tenantId: s.tenantId, userId: s.userId };
  const ids = await withTenant(s.tenantId, async tx => {
    await ops.saveFulfillment(tx, s.storeId, who, fulfillmentSchema.parse({ delivery: 'on', pickup: 'on', cash: 'on', pix: 'on', pickupEta: '15',
      areas: JSON.stringify([{ name: 'Centro', fee: '5,00', minOrder: '', eta: 40, active: true }]) }));
    const [area] = await tx`SELECT id FROM delivery_areas WHERE store_id = ${s.storeId}`;
    const cat = await menu.saveCategory(tx, s.storeId, { ...who, canChangePrice: true }, { name: 'Lanches', description: '', kind: 'normal', pizzaMaxFlavors: 2 });
    const product = await menu.saveProduct(tx, s.storeId, { ...who, canChangePrice: true }, productSchema.parse({ categoryId: cat, name: 'Combo', description: '', price: (priceCents / 100).toFixed(2).replace('.', ','), sizes: [], groupIds: [], available: 'on' }), null);
    await tx`UPDATE stores SET is_published = true WHERE id = ${s.storeId}`;
    return { areaId: area.id as string, product };
  });
  const profileId = await profile(adminId, p);
  await withPlatform(tx => setTenantBilling(tx, adminId, s.tenantId, profileId, 'ativa'));
  return { ...s, who, profileId, priceCents, ...ids };
}
type Shop = Awaited<ReturnType<typeof shop>>;

let phone = 11900000000;
async function order(s: Shop, loyaltyOptIn?: true, marketingOptIn?: true, coupon?: string, discount = 0) {
  const r = await withPlatform(tx => placeOrder(tx, s.slug, checkoutSchema.parse({
    idempotencyKey: randomUUID(), expectedTotalCents: s.priceCents + 500 - discount, loyaltyOptIn, marketingOptIn, coupon,
    items: [{ productId: s.product, options: [], quantity: 1, notes: '' }],
    name: 'Cliente Teste', phone: String(phone++), fulfillment: 'entrega', areaId: s.areaId, street: 'Rua A', streetNumber: '1', payment: 'pix', changeFor: '',
  }), { ip: null }));
  return r.orderId;
}
async function conclude(s: Shop, id: string) {
  for (const [from, to] of [['novo', 'confirmado'], ['confirmado', 'em_preparo'], ['em_preparo', 'saiu_entrega'], ['saiu_entrega', 'concluido']] as const) {
    await withTenant(s.tenantId, tx => admin.changeStatus(tx, s.storeId, s.who, id, from, to));
  }
}
const feeOf = (s: Shop, orderId: string) => withTenant(s.tenantId, async tx => (await tx`SELECT * FROM order_platform_fees WHERE order_id = ${orderId}`)[0]);
const month = monthOf(new Date(), TZ);
const future = (months: number) => { const d = new Date(); d.setUTCDate(15); d.setUTCMonth(d.getUTCMonth() + months); return d; };

describe('cupons de desconto', () => {
  it('trava a última vaga, calcula o total e mantém isolamento por loja', async () => {
    const adm = await newAdmin();
    const s = await shop('cupom-max', adm.userId);
    const other = await shop('cupom-outra', adm.userId);
    await withTenant(s.tenantId, tx => createCoupon(tx, s.storeId, s.who,
      { code: 'PRIMEIRO', discount: 500, minimum: 3000, max: 1, expiresAt: null }));
    await expect(withTenant(other.tenantId, tx => couponDiscount(tx, s.storeId, 'PRIMEIRO', 4000, new Date()))).rejects.toThrow(/indisponível/);
    await expect(order(s, undefined, undefined, 'PRIMEIRO')).rejects.toThrow(/mudaram/);
    const tries = await Promise.allSettled([
      order(s, undefined, undefined, 'PRIMEIRO', 500), order(s, undefined, undefined, 'PRIMEIRO', 500),
    ]);
    const success = tries.filter(result => result.status === 'fulfilled');
    expect(success).toHaveLength(1);
    expect(tries.filter(result => result.status === 'rejected')).toHaveLength(1);
    const id = (success[0] as PromiseFulfilledResult<string>).value;
    const [row] = await withTenant(s.tenantId, tx => tx`SELECT subtotal_cents, delivery_fee_cents, discount_cents, total_cents FROM orders WHERE id = ${id}`);
    expect(row).toMatchObject({ subtotal_cents: 4000, delivery_fee_cents: 500, discount_cents: 500, total_cents: 4000 });
  });
});

describe('campanhas com autorização', () => {
  it('exige confirmação do telefone solicitado, respeita descadastro e isola o público', async () => {
    const adm = await newAdmin();
    const s = await shop('crm-consentimento', adm.userId);
    const other = await shop('crm-outra-loja', adm.userId);
    const requested = await order(s, undefined, true);
    const [row] = await withTenant(s.tenantId, tx => tx`SELECT customer_phone FROM orders WHERE id = ${requested}`);
    const phone = row.customer_phone as string;
    await withTenant(s.tenantId, tx => writeCampaign(tx, s.storeId, s.who, { name: 'Novos', body: 'Confira o cardápio.', segment: 'novo' }));
    const lists = () => withTenant(s.tenantId, tx => listCampaigns(tx, s.storeId));
    expect(await lists()).toMatchObject({ drafts: [{ name: 'Novos' }], counts: [] });
    expect(await withPlatform(tx => marketingRequestForOrder(tx, requested))).toMatchObject({ pending: true, consent: false });
    await withTenant(other.tenantId, tx => confirmMarketingChoice(tx, s.storeId, [phone], true));
    await withTenant(s.tenantId, tx => confirmMarketingChoice(tx, s.storeId, ['11933333333'], true));
    expect((await lists()).counts).toEqual([]);
    await withTenant(s.tenantId, tx => confirmMarketingChoice(tx, s.storeId, [phone], true));
    expect((await lists()).counts).toEqual([{ segment: 'novo', size: 1 }]);
    expect(await withTenant(other.tenantId, tx => listCampaigns(tx, s.storeId))).toEqual({ drafts: [], counts: [] });
    await withPlatform(tx => optOutByOrder(tx, requested));
    await withTenant(s.tenantId, tx => confirmMarketingChoice(tx, s.storeId, [phone], true));
    expect((await lists()).counts).toEqual([]);
  });
});

describe('pontuação de fidelidade', () => {
  it('respeita adesão, congelamento da regra, isolamento e reversão única', async () => {
    const adm = await newAdmin();
    const s = await shop('loyalty-ok', adm.userId);
    const other = await shop('loyalty-outra', adm.userId);
    await withTenant(s.tenantId, tx => saveLoyalty(tx, s.storeId, s.who, 1000, true));
    const opted = await order(s, true);
    const regular = await order(s);
    await withTenant(s.tenantId, tx => saveLoyalty(tx, s.storeId, s.who, 200, false));
    await conclude(s, opted);
    await conclude(s, regular);
    await withTenant(s.tenantId, tx => creditCompletedOrder(tx, s.storeId, opted));
    expect(await withTenant(s.tenantId, tx => orderPoints(tx, opted))).toBe(4);
    expect(await withTenant(s.tenantId, tx => orderPoints(tx, regular))).toBe(0);
    expect(await withTenant(other.tenantId, tx => orderPoints(tx, opted))).toBe(0);
    await withTenant(s.tenantId, tx => reverseOrderPoints(tx, s.storeId, opted));
    await withTenant(s.tenantId, tx => reverseOrderPoints(tx, s.storeId, opted));
    expect(await withTenant(s.tenantId, tx => orderPoints(tx, opted))).toBe(0);
    expect(await withTenant(s.tenantId, tx => tx`SELECT kind FROM loyalty_entries WHERE order_id = ${opted}`)).toHaveLength(2);
  });
});

describe('taxa por pedido', () => {
  it('preserva o pedido anterior e exclui a comissão dos pedidos novos após o corte', async () => {
    const adm = await newAdmin();
    const s = await shop('taxa-corte', adm.userId);
    const oldOrder = await order(s);
    vi.stubEnv('MONTHLY_BILLING_CUTOVER_AT', '2025-01-01T00:00:00Z');
    try {
      const newOrder = await order(s);
      await conclude(s, oldOrder);
      expect(await feeOf(s, oldOrder)).toMatchObject({ fee_cents: '200' });
      await conclude(s, newOrder);
      expect(await feeOf(s, newOrder)).toBeUndefined();
      const [row] = await withTenant(s.tenantId, tx => tx`SELECT commission_enabled FROM orders WHERE id = ${newOrder}`);
      expect(row.commission_enabled).toBe(false);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('congela 5% dos produtos na conclusão, uma vez só; cancelado e mudança de taxa depois não alteram', async () => {
    const adm = await newAdmin();
    const s = await shop('taxa-ok', adm.userId);
    const a = await order(s);
    expect(await feeOf(s, a)).toBeUndefined(); // antes de concluir não há taxa
    await conclude(s, a);
    const f = await feeOf(s, a);
    expect(f).toMatchObject({ base_cents: '4000', fee_cents: '200', order_total_cents: '4500', exempt_reason: null, order_number: 1 });
    expect(f.profile_snapshot).toMatchObject({ mode: 'fixo', rateBps: 500, base: 'subtotal' });
    // chamar de novo não grava outra taxa
    const again = await withTenant(s.tenantId, tx => fees.freezeOrderFee(tx, { tenantId: s.tenantId, storeId: s.storeId, orderId: a, orderNumber: 1, channel: 'online', subtotalCents: 4000, totalCents: 4500, timezone: TZ, now: new Date() }));
    expect(again).toEqual({ feeCents: 200, created: false });
    // balcão e mesa não pagam
    expect(await withTenant(s.tenantId, tx => fees.freezeOrderFee(tx, { tenantId: s.tenantId, storeId: s.storeId, orderId: a, orderNumber: 1, channel: 'balcao', subtotalCents: 4000, totalCents: 4500, timezone: TZ, now: new Date() }))).toBeNull();
    // cancelado não gera taxa
    const b = await order(s);
    await withTenant(s.tenantId, tx => admin.cancelOrder(tx, s.storeId, s.who, b, 'novo', 'cliente desistiu'));
    expect(await feeOf(s, b)).toBeUndefined();
    // muda a taxa para 10%: o pedido antigo continua com 5%, o novo paga 10%
    await withPlatform(tx => saveProfile(tx, adm.userId, { name: `Perfil ${randomUUID().slice(0, 8)}`, description: '', mode: 'fixo', base: 'subtotal', rateBps: 1000, tiers: [], minFeeCents: null, maxFeeCents: null, monthlyCapCents: null }, s.profileId));
    const c = await order(s);
    await conclude(s, c);
    expect((await feeOf(s, c)).fee_cents).toBe('400');
    expect((await feeOf(s, a)).fee_cents).toBe('200');
    const lines = await withTenant(s.tenantId, tx => fees.monthFees(tx, s.tenantId, month));
    expect(fees.summarize(lines)).toEqual({ orders: 2, baseCents: 8000, feesCents: 600, creditsCents: 0, retainedCents: 0 });
  });

  it('cortesia registra o pedido com taxa zero', async () => {
    const adm = await newAdmin();
    const s = await shop('taxa-cortesia', adm.userId);
    await withPlatform(tx => setTenantBilling(tx, adm.userId, s.tenantId, s.profileId, 'cortesia'));
    const a = await order(s);
    await conclude(s, a);
    expect(await feeOf(s, a)).toMatchObject({ fee_cents: '0', exempt_reason: 'cortesia' });
  });

  it('faixas: pedidos concluídos ao mesmo tempo usam o acumulado certo (trava por estabelecimento)', async () => {
    const adm = await newAdmin();
    // 10% até R$ 100,00 no mês; 2% acima
    const s = await shop('taxa-faixas', adm.userId, 6000, { mode: 'faixas', rateBps: null, tiers: [{ startsAtCents: 0, rateBps: 1000 }, { startsAtCents: 10000, rateBps: 200 }] });
    const ids = [await order(s), await order(s), await order(s)];
    for (const id of ids) for (const [from, to] of [['novo', 'confirmado'], ['confirmado', 'em_preparo'], ['em_preparo', 'saiu_entrega']] as const) {
      await withTenant(s.tenantId, tx => admin.changeStatus(tx, s.storeId, s.who, id, from, to));
    }
    await Promise.all(ids.map(id => withTenant(s.tenantId, tx => admin.changeStatus(tx, s.storeId, s.who, id, 'saiu_entrega', 'concluido'))));
    const rows = await withTenant(s.tenantId, tx => tx`SELECT fee_cents FROM order_platform_fees WHERE tenant_id = ${s.tenantId}`);
    // 0→60: 6,00 | 60→120: 4,00 + 0,40 | 120→180: 1,20 = 11,60. A ordem de conclusão varia; sem a trava,
    // dois pedidos veriam o mesmo acumulado e pagariam 6,00 cada.
    expect(rows.map(r => Number(r.fee_cents)).sort((x, y) => y - x)).toEqual([600, 440, 120]);
  });

  it('a loja não altera a taxa, não grava fatura e não vê a taxa de outra loja', async () => {
    const adm = await newAdmin();
    const a = await shop('taxa-iso-a', adm.userId);
    const b = await shop('taxa-iso-b', adm.userId);
    const id = await order(a);
    await conclude(a, id);
    const upd = await withTenant(a.tenantId, tx => tx`UPDATE order_platform_fees SET fee_cents = 0 WHERE order_id = ${id}`);
    expect(upd.count).toBe(0);
    expect((await feeOf(a, id)).fee_cents).toBe('200');
    await expect(withTenant(a.tenantId, tx => tx`INSERT INTO platform_invoices (tenant_id, month, orders_count, base_cents, fees_cents, credits_cents, total_cents, status, due_date)
      VALUES (${a.tenantId}, ${month}, 0, 0, 0, 0, 0, 'zerada', ${month})`)).rejects.toThrow(/row-level security/);
    await expect(withTenant(a.tenantId, tx => tx`INSERT INTO platform_fee_credits (tenant_id, fee_id, amount_cents, reason, created_by)
      SELECT tenant_id, id, 200, 'fraude', ${a.userId} FROM order_platform_fees WHERE order_id = ${id}`)).rejects.toThrow(/row-level security/);
    // nem a plataforma consegue mudar o valor congelado
    await expect(withPlatform(tx => tx`UPDATE order_platform_fees SET fee_cents = 1 WHERE order_id = ${id}`)).rejects.toThrow('taxa do pedido é congelada');
    expect(await withTenant(b.tenantId, tx => tx`SELECT * FROM order_platform_fees WHERE order_id = ${id}`)).toEqual([]);
    expect(await withTenant(b.tenantId, tx => fees.monthFees(tx, a.tenantId, month))).toEqual([]);
  });
});

describe('fatura mensal', () => {
  it('fecha o mês uma vez só, estorno vira crédito e o que sobra passa para a próxima', async () => {
    const adm = await newAdmin();
    const s = await shop('fatura', adm.userId);
    const a = await order(s), b = await order(s);
    await conclude(s, a); await conclude(s, b);
    const actor = { userId: adm.userId };
    await expect(withPlatform(tx => fees.closeMonth(tx, actor, month))).rejects.toThrow('ainda não terminou');

    // fecha o mês atual "no futuro"
    const r1 = await withPlatform(tx => fees.closeMonth(tx, actor, month, future(1)));
    expect(r1.created).toBeGreaterThanOrEqual(1);
    const r2 = await withPlatform(tx => fees.closeMonth(tx, actor, month, future(1)));
    expect(r2.created).toBe(0); // rodar de novo não duplica
    const [inv] = await withTenant(s.tenantId, tx => fees.listTenantInvoices(tx, s.tenantId));
    expect(inv).toMatchObject({ month, ordersCount: 2, baseCents: 8000, feesCents: 400, creditsCents: 0, totalCents: 400, status: 'a_pagar' });
    expect((await withTenant(s.tenantId, tx => fees.listTenantInvoices(tx, s.tenantId))).length).toBe(1);

    // estorno da taxa do pedido A (já faturada): vira crédito
    const feeA = (await feeOf(s, a)).id;
    await withPlatform(tx => fees.refundFee(tx, actor, feeA, 'pedido de teste'));
    await expect(withPlatform(tx => fees.refundFee(tx, actor, feeA, 'de novo'))).rejects.toThrow('já foi estornada');
    expect(await withTenant(s.tenantId, tx => fees.pendingCredit(tx, s.tenantId))).toBe(200);

    // pagamento manual
    await withPlatform(tx => fees.markInvoicePaid(tx, actor, inv.id, 'Pix recebido'));
    await expect(withPlatform(tx => fees.markInvoicePaid(tx, actor, inv.id, ''))).rejects.toThrow('não está em aberto');

    // mês seguinte sem pedidos: fatura zerada que carrega o crédito
    const next = monthOf(future(1), TZ);
    await withPlatform(tx => fees.closeMonth(tx, actor, next, future(2)));
    const [inv2] = await withTenant(s.tenantId, tx => fees.listTenantInvoices(tx, s.tenantId));
    expect(inv2).toMatchObject({ month: next, feesCents: 0, creditsCents: 200, totalCents: 0, carryOutCents: 200, status: 'zerada' });

    // dois meses depois: pedido de R$ 40,00 (taxa 2,00) menos o crédito de 2,00 = zero; outro pedido paga
    const c = await order(s), d = await order(s);
    for (const id of [c, d]) {
      await withTenant(s.tenantId, async tx => {
        const [o] = await tx`SELECT number FROM orders WHERE id = ${id}`;
        return fees.freezeOrderFee(tx, { tenantId: s.tenantId, storeId: s.storeId, orderId: id, orderNumber: o.number, channel: 'online', subtotalCents: 4000, totalCents: 4500, timezone: TZ, now: future(2) });
      });
    }
    const m3 = monthOf(future(2), TZ);
    await expect(withPlatform(tx => fees.closeMonth(tx, actor, month, future(3)))).rejects.toThrow('Feche os meses em ordem');
    await withPlatform(tx => fees.closeMonth(tx, actor, m3, future(3)));
    const [inv3] = await withTenant(s.tenantId, tx => fees.listTenantInvoices(tx, s.tenantId));
    expect(inv3).toMatchObject({ month: m3, ordersCount: 2, feesCents: 400, creditsCents: 200, totalCents: 200, carryOutCents: 0, status: 'a_pagar' });
    expect(await withTenant(s.tenantId, tx => fees.pendingCredit(tx, s.tenantId))).toBe(0);
    // taxa faturada não muda de fatura
    await expect(withPlatform(tx => tx`UPDATE order_platform_fees SET invoice_id = ${inv2.id} WHERE id = ${feeA}`)).rejects.toThrow('taxa já faturada');
    const logs = await withPlatform(tx => tx`SELECT action FROM audit_logs WHERE tenant_id = ${s.tenantId} AND action LIKE 'fatura.%' ORDER BY id`);
    expect(logs.map(l => l.action)).toEqual(['fatura.fechada', 'fatura.estorno', 'fatura.paga', 'fatura.fechada', 'fatura.fechada']);
  });

  it('alertas: pedido aberto há mais de 24 h e muitos cancelamentos', async () => {
    const adm = await newAdmin();
    const s = await shop('alerta', adm.userId);
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) ids.push(await order(s));
    await withPlatform(tx => tx`UPDATE orders SET created_at = now() - interval '25 hours' WHERE id = ${ids[0]}`);
    for (const id of ids.slice(1, 3)) await withTenant(s.tenantId, tx => admin.cancelOrder(tx, s.storeId, s.who, id, 'novo', 'teste de alerta'));
    const alerts = await withPlatform(tx => fees.feeAlerts(tx));
    expect(alerts.find(x => x.tenantId === s.tenantId)).toMatchObject({ openOver24h: 1, orders30d: 5, canceled30d: 2 });
    const m = await withPlatform(tx => fees.billingMetrics(tx));
    expect(m.monthOrders).toBeGreaterThan(0);
  });
});
