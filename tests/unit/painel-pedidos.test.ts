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
    // Mesmas mensagens profissionais dos avisos automáticos.
    const saiu = statusMessage({ ...base, status: 'saiu_entrega' }, 'https://x/pedido/abc');
    expect(saiu).toContain('Maria, o pedido #7 da Lanche Bom saiu para entrega.');
    expect(saiu).toContain('https://x/pedido/abc');
    expect(statusMessage({ ...base, status: 'cancelado', cancelReason: 'acabou o pão' }, 'u')).toContain('Motivo: acabou o pão');
    // Etapa que não tem mensagem profissional continua com o texto curto.
    expect(statusMessage({ ...base, status: 'aguardando_pagamento' }, 'u')).toContain('aguardando o pagamento do Pix');
  });
  it('formata telefone com DDD', () => {
    expect(formatPhone('11988887777')).toBe('(11) 98888-7777');
    expect(formatPhone('1133334444')).toBe('(11) 3333-4444');
    expect(formatPhone('5511988887777')).toBe('(11) 98888-7777');
    expect(formatPhone('123')).toBe('123');
  });
});
