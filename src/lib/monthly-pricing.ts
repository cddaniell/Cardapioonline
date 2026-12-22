/** Valores fixos da oferta 2.0, em centavos de BRL. */
export const MONTHLY_PLANS = [
  { code: 'essencial', name: 'Essencial', cents: 7_999 },
  { code: 'profissional', name: 'Profissional', cents: 14_999 },
  { code: 'rede', name: 'Rede', cents: 34_999 },
] as const;

export function monthlyPlan(code: string) {
  return MONTHLY_PLANS.find(plan => plan.code === code) ?? null;
}
