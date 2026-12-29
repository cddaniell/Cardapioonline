import { describe, expect, it } from 'vitest';
import { alertText } from '@/lib/order-alert-text';

const base = { firstName: 'Maria', storeName: 'Pizzaria Bella', number: 12, trackUrl: 'https://x.test/pedido/abc' };
describe('mensagens dos avisos de pedido', () => {
  it('cada etapa com dados reais e o link', () => {
    expect(alertText('confirmado', { ...base, fulfillment: 'entrega' })).toContain('Maria, a Pizzaria Bella confirmou seu pedido #12');
    expect(alertText('pronto', { ...base, fulfillment: 'entrega' })).toContain('aguardando a saída para entrega');
    expect(alertText('saiu_entrega', { ...base, fulfillment: 'entrega' })).toContain('saiu para entrega');
    expect(alertText('pronto_retirada', { ...base, fulfillment: 'retirada' })).toContain('já pode retirar');
    expect(alertText('concluido', { ...base, fulfillment: 'retirada' })).not.toContain('https://');
    for (const st of ['confirmado', 'em_preparo', 'saiu_entrega'] as const) expect(alertText(st, { ...base, fulfillment: 'entrega' })).toContain(base.trackUrl);
  });
  it('não manda etapa que não combina com a modalidade', () => {
    expect(alertText('saiu_entrega', { ...base, fulfillment: 'retirada' })).toBeNull();
    expect(alertText('pronto_retirada', { ...base, fulfillment: 'entrega' })).toBeNull();
    expect(alertText('aguardando_pagamento', { ...base, fulfillment: 'entrega' })).toBeNull();
  });
  it('cancelamento: motivo só quando existe; nada de prazo ou valor inventado', () => {
    expect(alertText('cancelado', { ...base, fulfillment: 'entrega', cancelReason: 'Sem massa' })).toContain('Motivo: Sem massa');
    const t = alertText('cancelado', { ...base, fulfillment: 'entrega' })!;
    expect(t).not.toContain('Motivo');
    expect(t).not.toMatch(/R\$|minutos|reembols/i);
  });
  it('nome com formatação do WhatsApp ou quebra de linha não bagunça a mensagem', () => {
    expect(alertText('confirmado', { ...base, firstName: '*Jo\não*', fulfillment: 'entrega' })).toContain('Jo ão, a Pizzaria');
  });
});
