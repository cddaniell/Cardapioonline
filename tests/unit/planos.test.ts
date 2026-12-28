import { describe, expect, it } from 'vitest';
import {
  MONTHLY_PLANS, TRIAL_DAYS, daysBetween, daysInMonth, formatDateBr, higherPlan, isPlanCode, monthlyPlan, nextPlan, planForOrders,
  planRange, proratedCents, subscriptionLabel, subscriptionPhase, trialDaysLeft, usageLevel,
} from '@/lib/monthly-pricing';
import { formatDocument, isValidCnpj, isValidDocument } from '@/lib/cpf';
import { TERMS_VERSION } from '@/lib/legal';

const plan = (c: string) => monthlyPlan(c)!;

describe('planos mensais', () => {
  it('preços, limites e IA aprovados (centavos)', () => {
    expect(MONTHLY_PLANS.map(p => [p.code, p.cents, p.maxOrders, p.aiDaily])).toEqual([
      ['essencial', 7_999, 300, 100], ['profissional', 14_999, 470, null], ['rede', 22_999, null, null],
    ]);
    expect(TRIAL_DAYS).toBe(14);
    expect(isPlanCode('rede')).toBe(true);
    expect(isPlanCode('completo')).toBe(false);
    expect(monthlyPlan('x')).toBeNull();
  });

  it('o plano do mês segue a quantidade de pedidos', () => {
    expect(planForOrders(0).code).toBe('essencial');
    expect(planForOrders(300).code).toBe('essencial');
    expect(planForOrders(301).code).toBe('profissional');
    expect(planForOrders(470).code).toBe('profissional');
    expect(planForOrders(471).code).toBe('rede');
    expect(planForOrders(10_000).code).toBe('rede');
    expect(higherPlan(plan('profissional'), plan('essencial')).code).toBe('profissional');
    expect(nextPlan(plan('essencial'))?.code).toBe('profissional');
    expect(nextPlan(plan('rede'))).toBeNull();
    expect(planRange(plan('essencial'))).toBe('até 300 pedidos por mês');
    expect(planRange(plan('profissional'))).toMatch(/de 301 a 470/);
    expect(planRange(plan('rede'))).toMatch(/acima de 470.*sem limite/);
  });

  it('avisos de uso: 80% é "perto", acima do limite é "passou"; Premium nunca passa', () => {
    expect(usageLevel(239, plan('essencial'))).toBe('ok');
    expect(usageLevel(240, plan('essencial'))).toBe('perto');
    expect(usageLevel(301, plan('essencial'))).toBe('passou');
    expect(usageLevel(5_000, plan('rede'))).toBe('ok');
  });

  it('proporcional aos dias e contagem de dias', () => {
    expect(daysInMonth('2024-02-01')).toBe(29);
    expect(daysInMonth('2026-02-01')).toBe(28);
    expect(daysBetween('2021-03-15', '2021-04-01')).toBe(17);
    expect(proratedCents(7_999, 17, 31)).toBe(Math.round(7_999 * 17 / 31));
    expect(proratedCents(7_999, 31, 31)).toBe(7_999);
    expect(proratedCents(7_999, 0, 31)).toBe(0);
  });

  it('fase da assinatura e rótulo do admin', () => {
    const now = new Date('2026-05-20T12:00:00Z');
    const trialEndsAt = new Date('2026-05-24T15:00:00Z');
    expect(subscriptionPhase(null, now)).toBe('assinar');
    expect(subscriptionPhase({ status: 'teste', subscribedAt: null, trialEndsAt: null }, now)).toBe('assinar');
    expect(subscriptionPhase({ status: 'teste', subscribedAt: now, trialEndsAt }, now)).toBe('teste');
    expect(subscriptionPhase({ status: 'teste', subscribedAt: now, trialEndsAt }, new Date('2026-05-25T00:00:00Z'))).toBe('ativa');
    expect(subscriptionPhase({ status: 'cancelada', subscribedAt: now, trialEndsAt }, now)).toBe('assinar');
    expect(subscriptionPhase({ status: 'cortesia', subscribedAt: null, trialEndsAt: null }, now)).toBe('cortesia');
    expect(subscriptionPhase({ status: 'inadimplente', subscribedAt: now, trialEndsAt: null }, now)).toBe('inadimplente');
    expect(trialDaysLeft(trialEndsAt, now)).toBe(5);
    expect(formatDateBr(trialEndsAt)).toBe('24/05/2026');
    expect(subscriptionLabel({ sub_status: 'teste', subscribed_at: now, trial_ends_at: trialEndsAt, plan_code: 'profissional' }, now)).toBe('Teste grátis até 24/05/2026 · Pro');
    expect(subscriptionLabel({ sub_status: 'teste', subscribed_at: null, trial_ends_at: null, plan_code: null }, now)).toBe('Aguardando assinatura');
    expect(subscriptionLabel({ sub_status: 'ativa', subscribed_at: now, trial_ends_at: null, plan_code: 'rede' }, now)).toBe('Mensalidade · Premium');
  });
});

describe('CPF e CNPJ de cobrança', () => {
  it('aceita CPF e CNPJ válidos e formata', () => {
    expect(isValidCnpj('11.222.333/0001-81')).toBe(true);
    expect(isValidCnpj('11.111.111/1111-11')).toBe(false);
    expect(isValidCnpj('11222333000182')).toBe(false);
    expect(isValidDocument('529.982.247-25')).toBe(true);
    expect(isValidDocument('11222333000181')).toBe(true);
    expect(isValidDocument('123')).toBe(false);
    expect(formatDocument('11222333000181')).toBe('11.222.333/0001-81');
    expect(formatDocument('52998224725')).toBe('529.982.247-25');
  });
});

describe('versão dos termos', () => {
  it('é uma data AAAA-MM-DD', () => {
    expect(TERMS_VERSION).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
