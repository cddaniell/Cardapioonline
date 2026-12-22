import { describe, expect, it } from 'vitest';
import { managementReportInput } from '@/server/reports/insights';
import { isPeriod, type SalesReport } from '@/server/reports/service';

describe('análise gerencial', () => {
  it('monta os agregados sem nomes de produto nem campos extras de pedidos', () => {
    const day = { day: '2025-01-02', orders: 2, revenueCents: 6800, name: 'Nome privado', phone: '11900000000' };
    const report: SalesReport = {
      orders: 2, revenueCents: 6800, averageCents: 3400, deliveryFeesCents: 0, canceled: 1, platformFeesCents: 0,
      byDay: [day], byHour: [{ hour: 13, orders: 2 }], byChannel: [{ channel: 'balcao', orders: 2, revenueCents: 6800 }],
      byPayment: [{ method: 'pix', orders: 2, revenueCents: 6800 }], byFulfillment: [],
      topProducts: [{ name: 'Texto que não deve sair do servidor', quantity: 2, revenueCents: 6800 }],
    };
    const input = managementReportInput('7d', report);
    expect(input).toMatchObject({ pedidos: 2, vendasCentavos: 6800, ticketMedioCentavos: 3400, cancelados: 1 });
    expect(input.porDia).toEqual([{ day: '2025-01-02', orders: 2, revenueCents: 6800 }]);
    expect(JSON.stringify(input)).not.toMatch(/Nome privado|11900000000|Texto que não deve sair/);
  });

  it('aceita somente períodos definidos pelo relatório', () => {
    expect(isPeriod('7d')).toBe(true);
    expect(isPeriod('constructor')).toBe(false);
    expect(isPeriod('__proto__')).toBe(false);
  });
});
