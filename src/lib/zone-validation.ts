import { z } from 'zod';
import { parseMoney } from './money';
import { areaM2, ZONE_COLORS } from './zones';

const money = (label: string, optional = false) => z.string().optional().transform((v, ctx) => {
  if (!v || !v.trim()) { if (optional) return 0; ctx.addIssue({ code: 'custom', message: `Informe ${label}. Ex.: 5,00` }); return z.NEVER; }
  const c = parseMoney(v);
  if (c === null || c > 1_000_000) { ctx.addIssue({ code: 'custom', message: 'Valor inválido. Ex.: 5,00' }); return z.NEVER; }
  return c;
});

const coord = z.tuple([z.number().min(-90).max(90), z.number().min(-180).max(180)])
  .transform(([la, lo]) => [Math.round(la * 1e6) / 1e6, Math.round(lo * 1e6) / 1e6] as [number, number]);

/** Zona de entrega no mapa: raio (km, a partir da loja) ou área desenhada (pontos no mapa). */
export const zoneSchema = z.object({
  id: z.uuid().optional().or(z.literal('').transform(() => undefined)),
  name: z.string().trim().min(1, 'Dê um nome para a zona. Ex.: Centro').max(80),
  kind: z.enum(['raio', 'poligono'], { error: 'Escolha raio ou área desenhada.' }),
  radiusKm: z.string().optional(),
  polygon: z.string().optional(),
  fee: money('a taxa de entrega'),
  minOrder: money('o pedido mínimo', true),
  eta: z.coerce.number({ error: 'Informe o tempo.' }).int('Tempo em minutos inteiros.').min(5, 'Mínimo de 5 minutos.').max(240, 'Máximo de 240 minutos.'),
  active: z.union([z.literal('on'), z.literal('1'), z.literal('true')]).optional().transform(v => !!v),
  color: z.enum(ZONE_COLORS).catch(ZONE_COLORS[0]),
}).transform((d, ctx) => {
  if (d.kind === 'raio') {
    const km = Number((d.radiusKm ?? '').replace(',', '.'));
    if (!Number.isFinite(km) || km < 0.1 || km > 50) { ctx.addIssue({ code: 'custom', path: ['radiusKm'], message: 'Raio entre 0,1 e 50 km.' }); return z.NEVER; }
    return { ...d, radiusM: Math.round(km * 1000), polygon: null };
  }
  let pts: [number, number][];
  try { pts = z.array(coord).min(3).max(80).parse(JSON.parse(d.polygon ?? '')); }
  catch { ctx.addIssue({ code: 'custom', path: ['polygon'], message: 'Desenhe a área no mapa: toque em pelo menos 3 pontos em volta da região.' }); return z.NEVER; }
  if (areaM2({ kind: 'poligono', polygon: pts }) < 5_000) { ctx.addIssue({ code: 'custom', path: ['polygon'], message: 'A área desenhada está pequena demais. Toque nos pontos em volta da região.' }); return z.NEVER; }
  return { ...d, radiusM: null, polygon: pts };
});
export type ZoneInput = z.output<typeof zoneSchema>;
