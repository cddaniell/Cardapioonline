import { describe, expect, it } from 'vitest';
import { isFinal, isStale, nextStatuses, statusMessage, STALE_MINUTES } from '@/lib/order-status';
import { formatPhone } from '@/lib/text';

describe('passos do pedido no painel', () => {
  it('entrega: recebido → confirmado → preparo → saiu → concluído', () => {
    expect(nextStatuses('novo', 'entrega')).toEqual(['confirmado']);
    expect(nextStatuses('confirmado', 'entrega')).toEqual(['em_preparo']);
    expect(nextStatuses('em_preparo', 'entrega')).toEqual(['saiu_entrega']);
    expect(nextStatuses('saiu_entrega', 'entrega')).toEqual(['concluido']);
    expect(nextStatuses('concluido', 'entrega')).toEqual([]);
  });
  it('retirada termina em "pronto para retirar", nunca em "saiu para entrega"', () => {
    expect(nextStatuses('em_preparo', 'retirada')).toEqual(['pronto_retirada']);
    expect(nextStatuses('pronto', 'retirada')).toEqual(['pronto_retirada']);
    expect(nextStatuses('pronto_retirada', 'retirada')).toEqual(['concluido']);
  });
  it('finalizados não têm próximo passo', () => {
    expect(nextStatuses('cancelado', 'entrega')).toEqual([]);
    expect(isFinal('cancelado') && isFinal('concluido') && !isFinal('novo')).toBe(true);
  });
  it('pedido parado: só "recebido" e só depois de 10 minutos', () => {
    const at = new Date('2026-12-10T12:00:00Z');
    const later = (min: number) => new Date(at.getTime() + min * 60_000);
    expect(isStale('novo', at, later(STALE_MINUTES - 1))).toBe(false);
    expect(isStale('novo', at, later(STALE_MINUTES))).toBe(true);
    expect(isStale('confirmado', at, later(60))).toBe(false);
  });
});

describe('mensagens e formatos', () => {
  it('avisa o cliente pelo primeiro nome, com a situação e o link', () => {
    const base = { customerName: 'Maria da Silva', number: 7, storeName: 'Lanche Bom', fulfillment: 'entrega' as const };
    expect(statusMessage({ ...base, status: 'saiu_entrega' }, 'https://x/pedido/abc'))
      .toBe('Olá, Maria! Seu pedido #7 em Lanche Bom saiu para entrega.\n\nAcompanhe: https://x/pedido/abc');
    expect(statusMessage({ ...base, status: 'cancelado', cancelReason: 'acabou o pão' }, 'u')).toContain('foi cancelado. Motivo: acabou o pão');
  });
  it('formata telefone com DDD', () => {
    expect(formatPhone('11988887777')).toBe('(11) 98888-7777');
    expect(formatPhone('1133334444')).toBe('(11) 3333-4444');
    expect(formatPhone('5511988887777')).toBe('(11) 98888-7777');
    expect(formatPhone('123')).toBe('123');
  });
});
