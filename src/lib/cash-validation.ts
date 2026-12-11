import { z } from 'zod';
import { parseMoney } from './money';

/** Valor em reais digitado ("150,00") → centavos. */
const money = (label: string, opts: { min: number; max: number }) => z.string().transform((v, ctx) => {
  const c = v.trim() ? parseMoney(v) : opts.min === 0 ? 0 : null;
  if (c === null || c < opts.min || c > opts.max) { ctx.addIssue({ code: 'custom', message: `${label} inválido. Ex.: 100,00` }); return z.NEVER; }
  return c;
});

export const openCashSchema = z.object({ opening: money('Fundo de troco', { min: 0, max: 100_000_00 }) });
export const cashMovementSchema = z.object({
  sessionId: z.uuid(),
  kind: z.enum(['sangria', 'suprimento']),
  amount: money('Valor', { min: 1, max: 100_000_00 }),
  reason: z.string().trim().min(3, 'Escreva o motivo.').max(200, 'Use até 200 caracteres.'),
});
export const closeCashSchema = z.object({
  sessionId: z.uuid(),
  counted: money('Valor contado', { min: 0, max: 1_000_000_00 }),
  note: z.string().trim().max(300, 'Use até 300 caracteres.').optional().default(''),
});
