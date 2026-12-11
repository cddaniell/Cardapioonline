import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { withPlatform, withTenant } from '@/server/db';
import * as pos from '@/server/pos/service';
import * as reports from '@/server/reports/service';
import { customersCsv, salesCsv } from '@/server/reports/export';
import { counterSaleSchema } from '@/lib/pos-validation';
import { newOwnerWithStore } from '../support/factory';

process.env.APP_ENCRYPTION_KEY ??= 'chave-de-desenvolvimento-com-mais-de-32-caracteres';
const TZ = 'America/Sao_Paulo';

async function shop(label: string) {
  const s = await newOwnerWithStore(label, { starterMenu: true });
  const ids = await withTenant(s.tenantId, async tx => {
    const [b] = await tx`SELECT id FROM products WHERE store_id = ${s.storeId} AND name = 'X-Burguer'`;
    const [r] = await tx`SELECT id FROM products WHERE store_id = ${s.storeId} AND name LIKE 'Refrigerante%'`;
    return { burger: b.id as string, soda: r.id as string };
  });
  return { ...s, who: { tenantId: s.tenantId, userId: s.userId }, ...ids };
}
type Shop = Awaited<ReturnType<typeof shop>>;

/** Venda no balcão: X-Burguer (25,00) × qty + refrigerante (6,00). */
async function sell(s: Shop, o: { qty?: number; phone?: string; name?: string; payment?: 'dinheiro' | 'cartao' | 'pix' } = {}) {
  const qty = o.qty ?? 1;
  return withTenant(s.tenantId, tx => pos.createCounterSale(tx, s.storeId, s.who, counterSaleSchema.parse({
    idempotencyKey: randomUUID(), expectedTotalCents: 2500 * qty + 600,
    items: [{ productId: s.burger, options: [], quantity: qty }, { productId: s.soda, options: [], quantity: 1 }],
    customerName: o.name ?? '', phone: o.phone ?? '', payment: o.payment ?? 'dinheiro', changeFor: '', notes: '', sendToKitchen: false,
  })));
}

describe('relatórios', () => {
  it('soma vendas do período, por canal, pagamento, hora e produto; teste e cancelado ficam fora', async () => {
    const s = await shop('rel');
    await sell(s, { qty: 2, payment: 'pix' });           // 56,00
    await sell(s, { qty: 1, payment: 'dinheiro' });      // 31,00
    const t = await sell(s, { qty: 1 });                  // vira teste
    const c = await sell(s, { qty: 3 });                  // vira cancelado
    await withPlatform(async tx => {
      await tx`UPDATE orders SET is_test = true WHERE id = ${t.orderId}`;
      await tx`UPDATE orders SET status = 'cancelado', cancel_reason = 'teste' WHERE id = ${c.orderId}`;
    });
    const now = new Date();
    const { start, end } = reports.periodBounds('7d', now, TZ);
    const r = await withTenant(s.tenantId, tx => reports.salesReport(tx, s.storeId, TZ, start, end));
    expect(r).toMatchObject({ orders: 2, revenueCents: 8700, averageCents: 4350, canceled: 1, deliveryFeesCents: 0, platformFeesCents: 0 });
    expect(r.byChannel).toEqual([{ channel: 'balcao', orders: 2, revenueCents: 8700 }]);
    expect(r.byPayment).toEqual([{ method: 'pix', orders: 1, revenueCents: 5600 }, { method: 'dinheiro', orders: 1, revenueCents: 3100 }]);
    expect(r.topProducts[0]).toEqual({ name: 'X-Burguer', quantity: 3, revenueCents: 7500 });
    expect(r.byHour.reduce((n, h) => n + h.orders, 0)).toBe(2);
    const days = reports.fillDays(r.byDay, start, end, TZ);
    expect(days).toHaveLength(7);
    expect(days.at(-1)).toMatchObject({ orders: 2, revenueCents: 8700 });
  });

  it('períodos no fuso da loja', () => {
    const now = new Date('2026-03-15T02:00:00Z'); // 14/03 23:00 em São Paulo
    const hoje = reports.periodBounds('hoje', now, TZ);
    expect(hoje.start.toISOString()).toBe('2026-03-14T03:00:00.000Z');
    expect(hoje.end.toISOString()).toBe('2026-03-15T03:00:00.000Z');
    expect(reports.periodBounds('mes', now, TZ).start.toISOString()).toBe('2026-03-01T03:00:00.000Z');
    const prev = reports.periodBounds('mes-passado', now, TZ);
    expect([prev.start.toISOString(), prev.end.toISOString()]).toEqual(['2026-02-01T03:00:00.000Z', '2026-03-01T03:00:00.000Z']);
    expect(reports.periodBounds('30d', new Date('2026-01-10T15:00:00Z'), TZ).start.toISOString()).toBe('2025-12-12T03:00:00.000Z');
  });

  it('planilha de vendas sem dados pessoais e com registro na auditoria', async () => {
    const s = await shop('rel-csv');
    await sell(s, { phone: '(11) 97777-6666', name: 'Maria Cliente' });
    const { start, end } = reports.periodBounds('hoje', new Date(), TZ);
    const csv = await withTenant(s.tenantId, tx => salesCsv(tx, { ...s.who, ip: null }, s.storeId, TZ, 'hoje', start, end));
    expect(csv.startsWith('﻿Pedido;Data;Canal')).toBe(true);
    expect(csv).toContain('Balcão (PDV)');
    expect(csv).toContain(';31,00;');
    expect(csv).not.toMatch(/Maria|97777/);
    const [log] = await withPlatform(tx => tx`SELECT metadata FROM audit_logs WHERE tenant_id = ${s.tenantId} AND action = 'relatorio.exportado'`);
    expect(log.metadata).toEqual({ periodo: 'hoje', linhas: 1 });
  });
});

describe('clientes', () => {
  it('agrupa pelo WhatsApp, usa o nome mais recente e classifica em grupos', async () => {
    const s = await shop('cli');
    for (let i = 0; i < 3; i++) await sell(s, { phone: '(11) 91111-1111', name: i === 2 ? 'Ana Souza' : 'Ana' });
    await sell(s, { phone: '(11) 92222-2222', name: 'Bruno' });
    await sell(s, {}); // balcão sem telefone: não vira cliente
    const old = await sell(s, { phone: '(11) 93333-3333', name: 'Carla' });
    await withPlatform(tx => tx`UPDATE orders SET created_at = now() - interval '45 days' WHERE id = ${old.orderId}`);
    const now = new Date();
    const list = await withTenant(s.tenantId, tx => reports.listCustomers(tx, s.storeId, now));
    expect(list.map(c => [c.name, c.phone, c.orders, c.totalCents, c.segment])).toEqual([
      ['Bruno', '11922222222', 1, 3100, 'novo'],
      ['Ana Souza', '11911111111', 3, 9300, 'frequente'],
      ['Carla', '11933333333', 1, 3100, 'sumido'],
    ]); // do pedido mais recente para o mais antigo
    const found = await withTenant(s.tenantId, tx => reports.listCustomers(tx, s.storeId, now, { q: '2222' }));
    expect(found.map(c => c.name)).toEqual(['Bruno']);
    const byName = await withTenant(s.tenantId, tx => reports.listCustomers(tx, s.storeId, now, { q: 'souza' }));
    expect(byName.map(c => c.name)).toEqual(['Ana Souza']);
    expect(reports.segmentOf(2, now, now)).toBe('ativo');
  });

  it('pedido anonimizado (LGPD) e pedido de teste não aparecem', async () => {
    const s = await shop('cli-lgpd');
    const a = await sell(s, { phone: '(11) 94444-4444', name: 'Some' });
    const b = await sell(s, { phone: '(11) 95555-5555', name: 'Teste' });
    await withPlatform(async tx => {
      await tx`UPDATE orders SET customer_phone = '0000000000', customer_name = 'Removido' WHERE id = ${a.orderId}`;
      await tx`UPDATE orders SET is_test = true, customer_phone = '00000000000' WHERE id = ${b.orderId}`;
    });
    expect(await withTenant(s.tenantId, tx => reports.listCustomers(tx, s.storeId, new Date()))).toEqual([]);
  });

  it('planilha de clientes protege contra fórmula e registra a exportação sem os dados', async () => {
    const s = await shop('cli-csv');
    await sell(s, { phone: '(11) 96666-6666', name: '=HYPERLINK("x")' });
    const csv = await withTenant(s.tenantId, tx => customersCsv(tx, { ...s.who, ip: null }, s.storeId, TZ, new Date()));
    const row = csv.split('\r\n')[1];
    expect(row.startsWith(`"'=HYPERLINK(""x"")";(11) 96666-6666;1;31,00;31,00;`)).toBe(true);
    const [log] = await withPlatform(tx => tx`SELECT metadata FROM audit_logs WHERE tenant_id = ${s.tenantId} AND action = 'clientes.exportados'`);
    expect(log.metadata).toEqual({ linhas: 1 });
    expect(reports.csvCell('a;b')).toBe('"a;b"');
    expect(reports.csvCell('-5')).toBe("'-5");
  });

  it('uma loja não vê clientes nem vendas da outra', async () => {
    const a = await shop('cli-a');
    const b = await shop('cli-b');
    await sell(a, { phone: '(11) 97777-0000', name: 'Da loja A' });
    // B consultando com o id da loja A, dentro do próprio tenant: o RLS não deixa ver nada.
    expect(await withTenant(b.tenantId, tx => reports.listCustomers(tx, a.storeId, new Date()))).toEqual([]);
    const { start, end } = reports.periodBounds('7d', new Date(), TZ);
    expect(await withTenant(b.tenantId, tx => reports.salesReport(tx, a.storeId, TZ, start, end))).toMatchObject({ orders: 0, revenueCents: 0 });
  });
});
