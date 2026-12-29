import { z } from 'zod';
import { parseMoney } from './money';
import { isTimezone, isUf } from './hours';

/**
 * Validação das telas de horário e de entrega. As linhas chegam como JSON num campo oculto
 * (a tela é dinâmica), mas tudo é conferido aqui no servidor: nada vem pronto do navegador.
 */
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use o formato 18:00.');
const json = <T extends z.ZodType>(schema: T) => z.string().max(100_000).transform((v, ctx) => {
  try { return JSON.parse(v) as unknown; } catch { ctx.addIssue({ code: 'custom', message: 'Dados inválidos.' }); return z.NEVER; }
}).pipe(schema);
const bool = z.union([z.literal('on'), z.literal('1'), z.literal('true'), z.literal('')]).optional().transform(v => !!v);
const cents = (label: string, max: number) => z.string().transform((v, ctx) => {
  const c = v.trim() === '' ? 0 : parseMoney(v);
  if (c === null) { ctx.addIssue({ code: 'custom', message: `${label}: valor inválido. Ex.: 5,00` }); return z.NEVER; }
  if (c > max) { ctx.addIssue({ code: 'custom', message: `${label}: valor alto demais.` }); return z.NEVER; }
  return c;
});

export const hoursSchema = z.object({
  timezone: z.string().refine(isTimezone, 'Fuso horário inválido.'),
  state: z.string().trim().toUpperCase().refine(isUf, 'Escolha o estado da loja.'),
  city: z.string().trim().min(2, 'Escreva a cidade da loja.').max(80, 'Nome da cidade muito longo.'),
  shifts: json(z.array(z.object({ weekday: z.number().int().min(0).max(6), opens: time, closes: time })).max(28)),
});

export const specialDaySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Escolha a data.'),
  closed: z.enum(['1', '0']).transform(v => v === '1'),
  opens: time.optional().or(z.literal('').transform(() => undefined)),
  closes: time.optional().or(z.literal('').transform(() => undefined)),
  note: z.string().trim().max(80, 'Máximo de 80 caracteres.').default(''),
}).refine(d => d.closed || (d.opens && d.closes), { path: ['opens'], message: 'Informe o horário de abrir e de fechar.' })
  .transform(d => ({ ...d, opens: d.opens ?? null, closes: d.closes ?? null }));

const areaSchema = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(1, 'Informe o nome do bairro.').max(80),
  fee: cents('Taxa', 1000_00), minOrder: cents('Pedido mínimo', 10_000_00),
  eta: z.coerce.number({ message: 'Tempo de entrega inválido.' }).int().min(5, 'Tempo mínimo de 5 minutos.').max(240, 'Tempo máximo de 240 minutos.'),
  active: z.boolean(),
});

export const fulfillmentSchema = z.object({
  delivery: bool, pickup: bool, cash: bool, card: bool, pix: bool,
  pickupEta: z.coerce.number().int().min(5, 'Tempo mínimo de 5 minutos.').max(240, 'Tempo máximo de 240 minutos.'),
  areas: json(z.array(areaSchema).max(200, 'Limite de 200 bairros.')),
}).transform(d => ({ ...d, areas: d.areas.map(a => ({ id: a.id, name: a.name, feeCents: a.fee, minOrderCents: a.minOrder, etaMinutes: a.eta, active: a.active })) }));
