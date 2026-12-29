import { describe, expect, it } from 'vitest';
import { noticeLink } from '@/server/orders/notice-link';

process.env.APP_ENCRYPTION_KEY ??= 'chave-de-desenvolvimento-com-mais-de-32-caracteres';
const o = { id: '00000000-0000-4000-8000-000000000001', number: 12, customerName: 'Maria Silva', customerPhone: '11988887777', fulfillment: 'entrega' as const, channel: 'online' };

describe('aviso ao cliente sem a API da Meta (link oficial wa.me)', () => {
  it('abre a conversa com o cliente e a mensagem da nova etapa já escrita', () => {
    const url = new URL(noticeLink('https://loja.test', 'Pizzaria Bella', o, 'saiu_entrega')!);
    expect(url.origin).toBe('https://wa.me');
    expect(url.pathname).toBe('/5511988887777');
    const text = url.searchParams.get('text')!;
    expect(text).toContain('Maria, o pedido #12 da Pizzaria Bella saiu para entrega.');
    expect(text).toMatch(/https:\/\/loja\.test\/pedido\/00000000-0000-4000-8000-000000000001\.\S+/);
  });
  it('balcão, mesa, pedido de teste e cliente sem telefone não têm aviso', () => {
    expect(noticeLink('https://loja.test', 'L', { ...o, channel: 'balcao' }, 'confirmado')).toBeNull();
    expect(noticeLink('https://loja.test', 'L', { ...o, channel: 'mesa' }, 'confirmado')).toBeNull();
    expect(noticeLink('https://loja.test', 'L', { ...o, isTest: true }, 'confirmado')).toBeNull();
    expect(noticeLink('https://loja.test', 'L', { ...o, customerPhone: null }, 'confirmado')).toBeNull();
  });
});
