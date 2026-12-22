import 'server-only';

/** Ative depois de homologar a cobrança recorrente e comunicar a transição. */
export function monthlyBillingActive(now = new Date()): boolean {
  const value = process.env.MONTHLY_BILLING_CUTOVER_AT?.trim() ?? '';
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value)) return false;
  const cutover = new Date(value);
  return Number.isFinite(cutover.valueOf()) && cutover.toISOString() === value.replace('Z', '.000Z') && now >= cutover;
}
