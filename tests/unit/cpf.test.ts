import { describe, expect, it } from 'vitest';
import { formatCpf, isValidCpf } from '@/lib/cpf';

describe('CPF', () => {
  it('aceita CPF válido com ou sem pontuação', () => {
    expect(isValidCpf('529.982.247-25')).toBe(true);
    expect(isValidCpf('52998224725')).toBe(true);
  });
  it('recusa dígito errado, tamanho errado e números repetidos', () => {
    expect(isValidCpf('529.982.247-24')).toBe(false);
    expect(isValidCpf('5299822472')).toBe(false);
    expect(isValidCpf('111.111.111-11')).toBe(false);
    expect(isValidCpf('')).toBe(false);
  });
  it('formata para mostrar', () => {
    expect(formatCpf('52998224725')).toBe('529.982.247-25');
  });
});
