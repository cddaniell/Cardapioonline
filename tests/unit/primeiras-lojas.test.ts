import { describe, expect, it } from 'vitest';
import { daysLeft, PRIVACY_DEADLINE_DAYS, privacySchema } from '@/lib/privacy';
import { newProtocol } from '@/server/privacy/requests';

describe('privacidade: formulário do cliente', () => {
  it('limpa o telefone e aceita só os dois tipos de pedido', () => {
    expect(privacySchema.parse({ kind: 'exclusao', name: ' Ana ', phone: '(11) 98888-7777' })).toEqual({ kind: 'exclusao', name: 'Ana', phone: '11988887777', message: '' });
    expect(() => privacySchema.parse({ kind: 'corrigir', name: 'Ana', phone: '11988887777' })).toThrow();
    expect(() => privacySchema.parse({ kind: 'acesso', name: 'A', phone: '11988887777' })).toThrow();
    expect(() => privacySchema.parse({ kind: 'acesso', name: 'Ana', phone: '1234' })).toThrow();
  });

  it('recusa o telefone de zeros (usado para pedidos de teste e dados apagados)', () => {
    expect(() => privacySchema.parse({ kind: 'acesso', name: 'Ana', phone: '00000000000' })).toThrow();
    expect(() => privacySchema.parse({ kind: 'acesso', name: 'Ana', phone: '0000000000' })).toThrow();
  });

  it('conta os dias do prazo de 15 dias', () => {
    const created = new Date('2026-12-01T12:00:00Z');
    const deadline = new Date(created.getTime() + PRIVACY_DEADLINE_DAYS * 86_400_000);
    expect(daysLeft(deadline, created)).toBe(15);
    expect(daysLeft(deadline, new Date('2026-12-16T12:00:00Z'))).toBe(0);
    expect(daysLeft(deadline, new Date('2026-12-18T12:00:00Z'))).toBe(-2);
  });

  it('gera protocolos de 8 caracteres sem letras ambíguas', () => {
    const all = Array.from({ length: 200 }, newProtocol);
    for (const p of all) expect(p).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    expect(new Set(all).size).toBe(200);
  });
});
