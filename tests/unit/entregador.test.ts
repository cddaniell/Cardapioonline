import { describe, expect, it } from 'vitest';
import { courierText, routeLink, wazeLink } from '@/lib/courier';

const base = { number: 12, customerName: 'Joana', customerPhone: '11977776666', address: 'Rua Augusta, 500', areaName: 'Centro', reference: 'portão azul', city: 'São Paulo', totalCents: 3600, pixPaid: false, paymentLabel: 'Dinheiro', changeForCents: 5000 };

describe('mensagem do entregador', () => {
  it('com ponto marcado: rota, Waze, quanto cobrar e troco', () => {
    const t = courierText({ ...base, location: { lat: -23.55, lng: -46.63 } });
    expect(t).toContain('pedido #12');
    expect(t).toContain('Referência: portão azul');
    expect(t).toContain('destination=-23.55,-46.63');
    expect(t).toContain(wazeLink(-23.55, -46.63));
    expect(t).toContain('Cobrar *R$');
    expect(t).toContain('troco para R$');
  });
  it('sem ponto: busca pelo endereço e avisa', () => {
    const t = courierText({ ...base, location: null, pixPaid: true });
    expect(t).toContain('não marcou o ponto');
    expect(t).toContain('não cobrar');
    expect(routeLink(null, ['Rua A, 1', null, 'Centro'])).toContain(encodeURIComponent('Rua A, 1, Centro'));
  });
});
