import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { withPlatform, withTenant } from '@/server/db';
import * as pos from '@/server/pos/service';
import * as reports from '@/server/reports/service';
import { changePct, recentOrders, salesOverview, staleCashSession } from '@/server/dashboard/overview';
import { daySummary } from '@/server/orders/admin';
import { counterSaleSchema } from '@/lib/pos-validation';
import { newOwnerWithStore } from '../support/factory';

process.env.APP_ENCRYPTION_KEY ??= 'chave-de-desenvolvimento-com-mais-de-32-caracteres';
const TZ = 'America/Sao_Paulo';

async function shop(label: string) {
  const s = await newOwnerWithStore(label, { starterMenu: true });
  const burger = await withTenant(s.tenantId, async tx => (await tx`SELECT id FROM products WHERE store_id = ${s.storeId} AND name = 'X-Burguer'`)[0].id as string);
  return { ...s, who: { tenantId: s.tenantId, userId: s.userId }, burger };
}
type Shop = Awaited<ReturnType<typeof shop>>;
const sell = (s: Shop, qty = 1) => withTenant(s.tenantId, tx => pos.createCounterSale(tx, s.storeId, s.who, counterSaleSchema.parse({
  idempotencyKey: randomUUID(), expectedTotalCents: 2500 * qty, items: [{ productId: s.burger, options: [], quantity: qty }],
  customerName: '', phone: '', payment: 'dinheiro', changeFor: '', notes: '', sendToKitchen: false,
})));

describe('visão geral do turno', () => {
  it('usa a mesma regra dos Relatórios: sem teste, cancelado e comanda aberta', async () => {
    const s = await shop('vg');
    await sell(s, 2);                      // 50,00
    await sell(s, 1);                      // 25,00
    const t = await sell(s, 1), c = await sell(s, 3), tab = await sell(s, 2);
    await withPlatform(async tx => {
      await tx`UPDATE orders SET is_test = true WHERE id = ${t.orderId}`;
      await tx`UPDATE orders SET status = 'cancelado', cancel_reason = 'x' WHERE id = ${c.orderId}`;
      const [m] = await tx`INSERT INTO store_tables (tenant_id, store_id, name) SELECT tenant_id, id, 'Mesa VG' FROM stores WHERE id = ${s.storeId} RETURNING id`;
      await tx`UPDATE orders SET channel = 'mesa', table_id = ${m.id}, status = 'confirmado', tab_open = true WHERE id = ${tab.orderId}`;
    });
    const now = new Date();
    for (const period of ['hoje', '7d', '30d'] as const) {
      const ov = await withTenant(s.tenantId, tx => salesOverview(tx, s.storeId, TZ, period, now));
      const { start, end } = reports.periodBounds(period, now, TZ);
      const rep = await withTenant(s.tenantId, tx => reports.salesReport(tx, s.storeId, TZ, start, end));
      expect(ov.current).toEqual({ orders: rep.orders, revenueCents: rep.revenueCents, averageCents: rep.averageCents });
      expect(ov.current).toEqual({ orders: 2, revenueCents: 7500, averageCents: 3750 });
      expect(ov.series.reduce((n, p) => n + p.revenueCents, 0)).toBe(7500);
      expect(ov.series.at(-1)?.partial).toBe(true);
    }
    // O resumo do dia da tela de Pedidos segue a mesma regra (comanda aberta fica de fora).
    const ds = await withTenant(s.tenantId, tx => daySummary(tx, s.storeId, TZ, now));
    expect({ orders: ds.orders, totalCents: ds.totalCents }).toEqual({ orders: 2, totalCents: 7500 });
    const d7 = await withTenant(s.tenantId, tx => salesOverview(tx, s.storeId, TZ, '7d', now));
    expect(d7.series).toHaveLength(7);
    expect(d7.granularity).toBe('dia');
  });

  it('só compara quando existe base: loja nova não ganha porcentagem inventada', async () => {
    const s = await shop('vg-base');
    await sell(s, 1);
    const now = new Date();
    const fresh = await withTenant(s.tenantId, tx => salesOverview(tx, s.storeId, TZ, 'hoje', now));
    expect(fresh.previous).toBeNull();
    // Loja antiga com venda ontem no mesmo horário: compara.
    const y = await sell(s, 2);
    await withPlatform(async tx => {
      await tx`UPDATE stores SET created_at = now() - interval '40 days' WHERE id = ${s.storeId}`;
      await tx`UPDATE orders SET created_at = now() - interval '1 day' - interval '1 minute' WHERE id = ${y.orderId}`;
    });
    const old = await withTenant(s.tenantId, tx => salesOverview(tx, s.storeId, TZ, 'hoje', now));
    expect(old.previous).not.toBeNull();
    // Ontem até esta mesma hora (a venda foi 1 dia e 1 minuto atrás; só falha se o teste rodar no 1º minuto do dia).
    expect(old.previous?.revenueCents).toBe(5000);
    expect(old.current.revenueCents).toBe(2500);
    expect(changePct(2500, 5000)).toBe(-50);
    expect(changePct(2500, 0)).toBeNull();
    expect(changePct(2500, null)).toBeNull();
  });

  it('últimos pedidos e caixa esquecido aberto ficam só na loja certa', async () => {
    const a = await shop('vg-a'), b = await shop('vg-b');
    await sell(a, 1); await sell(b, 1); await sell(b, 2);
    const ra = await withTenant(a.tenantId, tx => recentOrders(tx, a.storeId));
    expect(ra).toHaveLength(1);
    // RLS: a loja A não enxerga pedidos da B nem pedindo pelo id da B.
    expect(await withTenant(a.tenantId, tx => recentOrders(tx, b.storeId))).toHaveLength(0);
    const now = new Date();
    await withPlatform(tx => tx`INSERT INTO cash_sessions (tenant_id, store_id, opened_by, opening_cents, opened_at)
      VALUES (${a.tenantId}, ${a.storeId}, ${a.userId}, 0, now() - interval '2 days')`);
    expect(await withTenant(a.tenantId, tx => staleCashSession(tx, a.storeId, TZ, now))).toBeInstanceOf(Date);
    expect(await withTenant(b.tenantId, tx => staleCashSession(tx, b.storeId, TZ, now))).toBeNull();
  });
});
