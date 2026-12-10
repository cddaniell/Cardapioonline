import { localDate, zonedToUtc } from './hours';

/** Fuso de referência da plataforma para fechar o mês e calcular vencimentos. */
export const PLATFORM_TZ = 'America/Sao_Paulo';
/** Dias para pagar depois do fechamento. */
export const DUE_DAYS = 7;

/** Primeiro dia do mês ("2026-12-01") da data no fuso informado. */
export const monthOf = (d: Date, tz: string) => `${localDate(d, tz).slice(0, 7)}-01`;

/** "2026-12" ou "2026-12-01" → "Dezembro de 2026". */
export function monthLabel(month: string) {
  const [y, m] = month.split('-').map(Number);
  const s = new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Mês anterior ao de `d` (no fuso da plataforma). */
export function previousMonth(d: Date) {
  const [y, m] = monthOf(d, PLATFORM_TZ).split('-').map(Number);
  return m === 1 ? `${y - 1}-12-01` : `${y}-${String(m - 1).padStart(2, '0')}-01`;
}

/**
 * Um mês só pode ser fechado a partir do dia 2 do mês seguinte (fuso de São Paulo).
 * A folga de um dia cobre lojas em fusos atrasados: nenhum pedido daquele mês ainda pode ser concluído.
 */
export function canCloseMonth(month: string, now: Date) {
  const [y, m] = month.split('-').map(Number);
  return now.getTime() >= zonedToUtc(m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1, 2, 0, PLATFORM_TZ).getTime();
}

/** Conta da fatura: taxas menos créditos. Crédito maior que as taxas sobra para a próxima fatura. */
export function invoiceMath(feesCents: number, creditsCents: number) {
  const diff = feesCents - creditsCents;
  return { totalCents: Math.max(0, diff), carryOutCents: Math.max(0, -diff) };
}

/**
 * Valores de uma fatura a partir das taxas do período. A taxa já retida no Pix online conta como
 * valor já pago (entra como crédito), junto com estornos e a sobra da fatura anterior.
 */
export function invoiceTotals(fees: { feeCents: number; retainedCents: number }[], creditsCents: number, carryInCents: number) {
  const feesCents = fees.reduce((s, f) => s + f.feeCents, 0);
  const retainedCents = fees.reduce((s, f) => s + f.retainedCents, 0);
  const allCredits = creditsCents + carryInCents + retainedCents;
  return { feesCents, creditsCents: allCredits, ...invoiceMath(feesCents, allCredits) };
}

/** Data de vencimento "AAAA-MM-DD": DUE_DAYS dias depois do fechamento. */
export function dueDate(closedAt: Date) {
  return localDate(new Date(closedAt.getTime() + DUE_DAYS * 86_400_000), PLATFORM_TZ);
}

export const INVOICE_STATUS = { a_pagar: 'A pagar', paga: 'Paga', zerada: 'Sem valor a pagar' } as const;
export type InvoiceStatus = keyof typeof INVOICE_STATUS;
export const EXEMPT_LABEL = { cortesia: 'isento (cortesia)', teste: 'isento (teste)', sem_taxa: 'sem taxa definida' } as const;

/** "2026-12-17" → "17/12/2026". */
export const formatDay = (day: string) => day.split('-').reverse().join('/');
