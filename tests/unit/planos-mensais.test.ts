import { describe, expect, it } from 'vitest';
import { monthlyTier } from '@/lib/monthly-pricing';

describe('catálogo mensal', () => {
  it.each([[0, 9_999], [150, 9_999], [151, 19_999], [250, 19_999], [251, 29_999], [10_000, 29_999]])(
    'classifica %i pedidos na mensalidade de %i centavos',
    (orders, amount) => expect(monthlyTier(orders)?.cents).toBe(amount),
  );

  it.each([-1, 1.5, NaN, Infinity])('recusa volume inválido %s', volume => {
    expect(monthlyTier(volume)).toBeNull();
  });
});
