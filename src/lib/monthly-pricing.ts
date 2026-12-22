/** Versão da proposta aprovada em preço. A contratação depende da política de cobrança. */
export const MONTHLY_CATALOG = {
  version: 'mensal-br-v1',
  currency: 'BRL',
  tiers: [
    { code: 'ate-150', min: 0, max: 150, label: 'Até 150 pedidos', cents: 9_999 },
    { code: '151-a-250', min: 151, max: 250, label: 'De 151 a 250 pedidos', cents: 19_999 },
    { code: '251-ou-mais', min: 251, max: null, label: 'A partir de 251 pedidos', cents: 29_999 },
  ],
} as const;

export function monthlyTier(orderCount: number) {
  if (!Number.isSafeInteger(orderCount) || orderCount < 0) return null;
  return MONTHLY_CATALOG.tiers.find(tier => orderCount >= tier.min && (tier.max === null || orderCount <= tier.max)) ?? null;
}
