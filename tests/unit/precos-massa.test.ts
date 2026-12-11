import { describe, expect, it } from 'vitest';
import { adjustedPrice } from '@/server/menu/service';
import { pizzaPrice } from '@/lib/cart';
import { bulkPriceSchema } from '@/lib/menu-validation';

describe('preços em massa e pizza', () => {
  it('reajuste percentual arredonda no centavo; valor soma ou tira', () => {
    expect(adjustedPrice(2590, { direction: 'aumentar', mode: 'percentual', amount: 1000 })).toBe(2849); // 25,90 + 10% = 28,49
    expect(adjustedPrice(2000, { direction: 'diminuir', mode: 'percentual', amount: 1550 })).toBe(1690);
    expect(adjustedPrice(2000, { direction: 'aumentar', mode: 'valor', amount: 150 })).toBe(2150);
    expect(adjustedPrice(100, { direction: 'diminuir', mode: 'valor', amount: 150 })).toBe(-50);
  });

  it('formulário: percentual em centésimos de %, valor em centavos, limites', () => {
    expect(bulkPriceSchema.parse({ categoryId: '', direction: 'aumentar', mode: 'percentual', amount: '10,5' })).toEqual({ categoryId: null, direction: 'aumentar', mode: 'percentual', amount: 1050 });
    expect(bulkPriceSchema.parse({ direction: 'diminuir', mode: 'valor', amount: '2,00' }).amount).toBe(200);
    expect(() => bulkPriceSchema.parse({ direction: 'diminuir', mode: 'percentual', amount: '100' })).toThrow();
    expect(() => bulkPriceSchema.parse({ direction: 'aumentar', mode: 'valor', amount: '0' })).toThrow();
    expect(() => bulkPriceSchema.parse({ direction: 'aumentar', mode: 'valor', amount: 'abc' })).toThrow();
  });

  it('pizza com preço fixo cobra a pizza escolhida primeiro', () => {
    expect(pizzaPrice([4000, 5500], 'fixo')).toBe(4000);
    expect(pizzaPrice([4000, 5500], 'maior')).toBe(5500);
    expect(pizzaPrice([4000, 5501], 'media')).toBe(4751);
  });
});
