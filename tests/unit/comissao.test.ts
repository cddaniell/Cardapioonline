import { describe, expect, it } from 'vitest';
import { calculateFee, describeProfile, feeApplies, type CommissionProfile } from '@/server/billing/commission';

const base: CommissionProfile = { mode: 'fixo', base: 'subtotal', rateBps: 500, tiers: [], minFeeCents: null, maxFeeCents: null, monthlyCapCents: null };
const order = (subtotalCents: number, totalCents = subtotalCents) => ({ subtotalCents, totalCents });

describe('percentual fixo', () => {
  it('5% de R$ 50,00 = R$ 2,50', () => {
    expect(calculateFee(base, order(5000)).feeCents).toBe(250);
  });
  it('arredonda meio centavo para cima, uma vez só', () => {
    expect(calculateFee({ ...base, rateBps: 550 }, order(1010)).feeCents).toBe(56);   // 55,55 → 56
    expect(calculateFee({ ...base, rateBps: 550 }, order(1009)).feeCents).toBe(55);   // 55,495 → 55
  });
  it('base subtotal ignora a entrega; base total inclui', () => {
    expect(calculateFee(base, order(5000, 5690)).feeCents).toBe(250);
    expect(calculateFee({ ...base, base: 'total' }, order(5000, 5690)).feeCents).toBe(285); // 284,5 → 285
  });
  it('pedido zerado não paga, nem com mínimo', () => {
    expect(calculateFee({ ...base, minFeeCents: 100 }, order(0)).feeCents).toBe(0);
  });
  it('aplica mínimo e máximo por pedido', () => {
    expect(calculateFee({ ...base, minFeeCents: 100 }, order(1000)).feeCents).toBe(100);      // 0,50 → mínimo 1,00
    expect(calculateFee({ ...base, maxFeeCents: 300 }, order(20000)).feeCents).toBe(300);     // 10,00 → máximo 3,00
  });
  it('respeita o teto mensal', () => {
    const p = { ...base, monthlyCapCents: 1000 };
    expect(calculateFee(p, order(10000), { baseCents: 0, feeCents: 800 }).feeCents).toBe(200);
    expect(calculateFee(p, order(10000), { baseCents: 0, feeCents: 1000 }).feeCents).toBe(0);
  });
  it('recusa valores inválidos', () => {
    expect(() => calculateFee(base, order(-1))).toThrow();
    expect(() => calculateFee(base, order(10.5))).toThrow();
  });
});

describe('faixas progressivas', () => {
  const tiers: CommissionProfile = { ...base, mode: 'faixas', rateBps: null, tiers: [{ startsAtCents: 0, rateBps: 600 }, { startsAtCents: 1_000_000, rateBps: 400 }] };
  it('pedido inteiro dentro da primeira faixa', () => {
    expect(calculateFee(tiers, order(10000)).feeCents).toBe(600);
  });
  it('pedido inteiro na segunda faixa', () => {
    expect(calculateFee(tiers, order(10000), { baseCents: 2_000_000, feeCents: 0 }).feeCents).toBe(400);
  });
  it('pedido que atravessa a fronteira é dividido entre as faixas', () => {
    // R$ 9.950 já faturados; pedido de R$ 100: R$ 50 a 6% + R$ 50 a 4% = 3,00 + 2,00
    expect(calculateFee(tiers, order(10000), { baseCents: 995_000, feeCents: 0 }).feeCents).toBe(500);
  });
  it('faixas precisam começar em zero', () => {
    expect(() => calculateFee({ ...tiers, tiers: [{ startsAtCents: 100, rateBps: 500 }] }, order(1000))).toThrow(/R\$ 0,00/);
  });
});

describe('isenção e descrição', () => {
  it('cortesia e teste vigente não pagam', () => {
    const now = new Date('2026-12-09T12:00:00Z');
    expect(feeApplies('cortesia', null, now)).toBe(false);
    expect(feeApplies('teste', new Date('2026-12-20'), now)).toBe(false);
    expect(feeApplies('teste', new Date('2026-12-01'), now)).toBe(true);
    expect(feeApplies('ativa', null, now)).toBe(true);
  });
  it('descreve o perfil em português', () => {
    expect(describeProfile({ ...base, rateBps: 550, minFeeCents: 100 }).replace(/\s/g, ' ')).toBe('5,5% dos produtos de cada pedido (mínimo de R$ 1,00 por pedido)');
  });
});
