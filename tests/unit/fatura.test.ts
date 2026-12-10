import { describe, expect, it } from 'vitest';
import { canCloseMonth, dueDate, invoiceMath, invoiceTotals, monthLabel, monthOf, previousMonth } from '@/lib/billing';

describe('fatura: regras puras', () => {
  it('mês de referência no fuso da loja', () => {
    // 01/01 02:00 UTC ainda é 31/12 em São Paulo
    expect(monthOf(new Date('2027-01-01T02:00:00Z'), 'America/Sao_Paulo')).toBe('2026-12-01');
    expect(monthOf(new Date('2027-01-01T04:00:00Z'), 'America/Sao_Paulo')).toBe('2027-01-01');
    expect(monthOf(new Date('2027-01-01T04:30:00Z'), 'America/Rio_Branco')).toBe('2026-12-01');
  });
  it('mês só fecha a partir do dia 2 do mês seguinte', () => {
    expect(canCloseMonth('2026-12-01', new Date('2026-12-31T12:00:00Z'))).toBe(false);
    expect(canCloseMonth('2026-12-01', new Date('2027-01-01T12:00:00Z'))).toBe(false);
    expect(canCloseMonth('2026-12-01', new Date('2027-01-02T03:00:00Z'))).toBe(true);
    expect(canCloseMonth('2026-11-01', new Date('2026-12-10T12:00:00Z'))).toBe(true);
  });
  it('crédito maior que a taxa sobra para a próxima fatura', () => {
    expect(invoiceMath(1000, 0)).toEqual({ totalCents: 1000, carryOutCents: 0 });
    expect(invoiceMath(1000, 300)).toEqual({ totalCents: 700, carryOutCents: 0 });
    expect(invoiceMath(200, 500)).toEqual({ totalCents: 0, carryOutCents: 300 });
  });
  it('rótulos e datas', () => {
    expect(monthLabel('2026-12-01')).toBe('Dezembro de 2026');
    expect(previousMonth(new Date('2027-01-15T12:00:00Z'))).toBe('2026-12-01');
    expect(dueDate(new Date('2027-01-02T12:00:00Z'))).toBe('2027-01-09');
  });

  it('taxa já retida no Pix online abate da fatura como crédito', () => {
    expect(invoiceTotals([{ feeCents: 200, retainedCents: 200 }], 0, 0)).toEqual({ feesCents: 200, creditsCents: 200, totalCents: 0, carryOutCents: 0 });
    expect(invoiceTotals([{ feeCents: 300, retainedCents: 200 }, { feeCents: 500, retainedCents: 0 }], 100, 50)).toEqual({ feesCents: 800, creditsCents: 350, totalCents: 450, carryOutCents: 0 });
  });
});
