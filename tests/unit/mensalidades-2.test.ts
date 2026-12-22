import { afterEach, describe, expect, it, vi } from 'vitest';
import { monthlyPlan } from '@/lib/monthly-pricing';
import { monthlyBillingActive } from '@/server/billing/policy';

afterEach(() => vi.unstubAllEnvs());

describe('oferta mensal 2.0', () => {
  it('mantém os valores aprovados em centavos', () => {
    expect(['essencial', 'profissional', 'rede'].map(code => monthlyPlan(code)?.cents)).toEqual([7999, 14999, 34999]);
    expect(monthlyPlan('plano-desconhecido')).toBeNull();
  });

  it('só muda a política a partir do instante configurado', () => {
    vi.stubEnv('MONTHLY_BILLING_CUTOVER_AT', '2027-01-01T03:00:00Z');
    expect(monthlyBillingActive(new Date('2027-01-01T02:59:59.999Z'))).toBe(false);
    expect(monthlyBillingActive(new Date('2027-01-01T03:00:00Z'))).toBe(true);
  });

  it.each(['', '2027-02-30T03:00:00Z', '2027-01-01', 'ontem'])('mantém o modelo vigente para data inválida %s', cutoff => {
    vi.stubEnv('MONTHLY_BILLING_CUTOVER_AT', cutoff);
    expect(monthlyBillingActive(new Date('2028-01-01'))).toBe(false);
  });
});
