import { describe, expect, it } from 'vitest';
import { priceCart, priceSelection, type PricingStore } from '@/lib/cart';
import { orderMessage } from '@/lib/order-message';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const store: PricingStore & { areas: { id: string; name: string; feeCents: number; minOrderCents: number; etaMinutes: number }[] } = {
  pizzaRule: 'maior',
  areas: [{ id: id(90), name: 'Centro', feeCents: 500, minOrderCents: 3000, etaMinutes: 40 }],
  categories: [
    { kind: 'normal', maxFlavors: 1, products: [
      { id: id(1), name: 'X-Burguer', priceCents: 2590, available: true, sizes: [], groups: [
        { id: id(10), name: 'Ponto', min: 1, max: 1, items: [{ id: id(11), name: 'Ao ponto', priceCents: 0 }, { id: id(12), name: 'Bem passado', priceCents: 0 }] },
        { id: id(20), name: 'Extras', min: 0, max: 2, items: [{ id: id(21), name: 'Bacon', priceCents: 400 }, { id: id(22), name: 'Ovo', priceCents: 200 }, { id: id(23), name: 'Queijo', priceCents: 300 }] },
      ] },
      { id: id(2), name: 'Esgotado', priceCents: 100, available: false, sizes: [], groups: [] },
    ] },
    { kind: 'pizza', maxFlavors: 2, products: [
      { id: id(3), name: 'Calabresa', priceCents: 0, available: true, sizes: [{ id: id(31), name: 'Grande', priceCents: 5000 }], groups: [] },
      { id: id(4), name: 'Portuguesa', priceCents: 0, available: true, sizes: [{ id: id(41), name: 'Grande', priceCents: 5800 }], groups: [] },
      { id: id(5), name: 'Frango', priceCents: 0, available: true, sizes: [{ id: id(51), name: 'Média', priceCents: 4000 }], groups: [] },
    ] },
  ],
};
const burger = (extra: object = {}) => ({ productId: id(1), options: [{ groupId: id(10), itemId: id(11) }], quantity: 1, ...extra });

describe('preço do carrinho', () => {
  it('soma produto, adicionais e quantidade', () => {
    const r = priceSelection(store, burger({ options: [{ groupId: id(10), itemId: id(12) }, { groupId: id(20), itemId: id(21) }, { groupId: id(20), itemId: id(22) }], quantity: 2 }));
    expect(r.ok && r.value).toMatchObject({ unitCents: 2590 + 600, lineCents: (2590 + 600) * 2, options: [{ optionName: 'Bem passado' }, { optionName: 'Bacon' }, { optionName: 'Ovo' }] });
  });
  it('obriga o mínimo e respeita o máximo do grupo', () => {
    expect(priceSelection(store, burger({ options: [] }))).toEqual({ ok: false, error: 'X-Burguer: escolha ponto.' });
    const three = [{ groupId: id(10), itemId: id(11) }, { groupId: id(20), itemId: id(21) }, { groupId: id(20), itemId: id(22) }, { groupId: id(20), itemId: id(23) }];
    expect(priceSelection(store, burger({ options: three }))).toMatchObject({ ok: false, error: expect.stringMatching(/no máximo 2/) });
  });
  it('recusa opção de outro grupo, repetida, esgotado e quantidade inválida', () => {
    expect(priceSelection(store, burger({ options: [{ groupId: id(10), itemId: id(21) }] }))).toMatchObject({ ok: false });
    expect(priceSelection(store, burger({ options: [{ groupId: id(10), itemId: id(11) }, { groupId: id(10), itemId: id(11) }] }))).toMatchObject({ ok: false, error: 'Adicional repetido.' });
    expect(priceSelection(store, { productId: id(2), options: [], quantity: 1 })).toEqual({ ok: false, error: 'Esgotado está esgotado.' });
    expect(priceSelection(store, burger({ quantity: 0 }))).toMatchObject({ ok: false });
    expect(priceSelection(store, burger({ quantity: 51 }))).toMatchObject({ ok: false });
    expect(priceSelection(store, { productId: id(99), options: [], quantity: 1 })).toMatchObject({ ok: false, error: 'Um item do carrinho saiu do cardápio.' });
  });
  it('pizza meio a meio cobra o mais caro (ou a média) no mesmo tamanho', () => {
    const half = { productId: id(3), sizeId: id(31), flavorIds: [id(3), id(4)], options: [], quantity: 1 };
    expect(priceSelection(store, half)).toMatchObject({ ok: true, value: { name: 'Calabresa / Portuguesa', sizeName: 'Grande', unitCents: 5800 } });
    expect(priceSelection({ ...store, pizzaRule: 'media' }, half)).toMatchObject({ ok: true, value: { unitCents: 5400 } });
    expect(priceSelection(store, { ...half, flavorIds: [id(3), id(5)] })).toMatchObject({ ok: false, error: 'O sabor Frango não tem o tamanho Grande.' });
    expect(priceSelection(store, { ...half, flavorIds: [id(3), id(4), id(5)] })).toMatchObject({ ok: false, error: 'Escolha até 2 sabores.' });
    expect(priceSelection(store, { ...half, sizeId: null })).toMatchObject({ ok: false, error: 'Escolha o tamanho de Calabresa.' });
    expect(priceSelection(store, { ...burger(), flavorIds: [id(1), id(3)] })).toMatchObject({ ok: false });
  });
  it('aplica taxa do bairro e pedido mínimo', () => {
    expect(priceCart(store, [burger()], 'entrega', id(90))).toEqual({ ok: false, error: expect.stringMatching(/^O pedido mínimo para Centro é de R\$\s30,00\.$/) });
    const r = priceCart(store, [burger({ quantity: 2 })], 'entrega', id(90));
    expect(r.ok && [r.value.subtotalCents, r.value.deliveryFeeCents, r.value.totalCents]).toEqual([5180, 500, 5680]);
    expect(priceCart(store, [burger()], 'retirada', null)).toMatchObject({ ok: true, value: { totalCents: 2590, deliveryFeeCents: 0 } });
    expect(priceCart(store, [burger()], 'entrega', id(91))).toEqual({ ok: false, error: 'Escolha o bairro de entrega.' });
    expect(priceCart(store, [], 'retirada', null)).toEqual({ ok: false, error: 'Seu carrinho está vazio.' });
  });
});

describe('mensagem do pedido para o WhatsApp', () => {
  it('traz número, itens, total, pagamento, endereço e link', () => {
    const m = orderMessage({
      storeName: 'Lanchonete', number: 7, customerName: 'Maria', customerPhone: '11988887777', fulfillment: 'entrega', areaName: 'Centro',
      street: 'Rua A', streetNumber: '10', complement: 'Apto 2', reference: 'Perto da praça', paymentMethod: 'dinheiro', changeForCents: 10000, notes: '',
      subtotalCents: 5180, deliveryFeeCents: 500, totalCents: 5680, etaMinutes: 40, trackUrl: 'https://x.test/pedido/abc',
      items: [{ name: 'X-Burguer', sizeName: null, quantity: 2, lineTotalCents: 5180, notes: 'sem cebola', options: [{ optionName: 'Bacon', priceCents: 400 }] }],
    });
    for (const s of ['*Pedido #7* – Lanchonete', '2x X-Burguer – R$ 51,80', '   + Bacon (R$ 4,00)', '   Obs.: sem cebola', 'Entrega (Centro): R$ 5,00', '*Total: R$ 56,80*',
      'Pagamento: Dinheiro – troco para R$ 100,00 (na entrega)', 'Entregar em: Rua A, 10 – Apto 2 – Centro', 'Referência: Perto da praça', 'Nome: Maria', 'Acompanhar o pedido: https://x.test/pedido/abc'])
      expect(m.replace(/ /g, ' ')).toContain(s);
  });
});
