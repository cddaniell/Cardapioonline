import { z } from 'zod';

const int = (label: string, min: number) => z.string().trim().transform((v, ctx) => {
  const n = Number(v.replace(/\./g, ''));
  if (!v || !Number.isInteger(n) || n < min || n > 1_000_000) { ctx.addIssue({ code: 'custom', message: `${label}: use um número inteiro${min ? ' maior que zero' : ''}.` }); return z.NEVER; }
  return n;
});
const on = z.union([z.literal('on'), z.literal('1'), z.literal('true')]).optional().transform(v => !!v);

/** Ligar o controle: quantidade de agora e o mínimo para o aviso de estoque baixo. */
export const trackingSchema = z.object({
  productId: z.uuid(),
  tracked: on,
  qty: z.string().optional(),
  min: int('Mínimo', 0),
}).transform((d, ctx) => {
  if (!d.tracked) return { productId: d.productId, tracked: false, qty: null, min: d.min };
  const q = int('Quantidade', 0).safeParse(d.qty ?? '');
  if (!q.success) { ctx.addIssue({ code: 'custom', path: ['qty'], message: 'Informe quantas unidades tem agora.' }); return z.NEVER; }
  return { productId: d.productId, tracked: true, qty: q.data, min: d.min };
});

/** Entrada (comprou), ajuste (contou: informa o total) ou perda (quebrou, venceu). */
export const moveSchema = z.object({
  productId: z.uuid(),
  kind: z.enum(['entrada', 'ajuste', 'perda']),
  qty: z.string(),
  note: z.string().trim().max(140, 'Use até 140 letras.').optional().transform(v => v ?? ''),
}).transform((d, ctx) => {
  const q = int('Quantidade', d.kind === 'ajuste' ? 0 : 1).safeParse(d.qty);
  if (!q.success) { ctx.addIssue({ code: 'custom', path: ['qty'], message: q.error.issues[0].message }); return z.NEVER; }
  return { productId: d.productId, kind: d.kind, qty: q.data, note: d.note };
});
