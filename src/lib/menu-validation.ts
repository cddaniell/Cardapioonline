import { z } from 'zod';
import { parseMoney } from './money';

const text = (max: number, msg = 'Muito longo.') => z.string().trim().max(max, msg);
export const money = (max = 100_000_00) => z.string().transform((v, ctx) => {
  const c = parseMoney(v);
  if (c === null) { ctx.addIssue({ code: 'custom', message: 'Valor inválido. Ex.: 12,50' }); return z.NEVER; }
  if (c > max) { ctx.addIssue({ code: 'custom', message: 'Valor alto demais.' }); return z.NEVER; }
  return c;
});
const bool = z.union([z.literal('on'), z.literal('1'), z.literal('true')]).optional().transform(v => !!v);

export const categorySchema = z.object({
  id: z.uuid().optional().or(z.literal('').transform(() => undefined)),
  name: z.string().trim().min(1, 'Informe o nome.').max(60),
  description: text(200),
  kind: z.enum(['normal', 'pizza']).default('normal'),
  pizzaMaxFlavors: z.coerce.number().int().min(1).max(4).default(2),
});

export const sizeSchema = z.object({ id: z.uuid().optional(), name: z.string().trim().min(1, 'Nome do tamanho.').max(40), price: money() });
export const productSchema = z.object({
  id: z.uuid().optional(),
  categoryId: z.uuid('Escolha a categoria.'),
  name: z.string().trim().min(1, 'Informe o nome.').max(80),
  description: text(500, 'Máximo de 500 caracteres.'),
  price: z.string().optional(),
  sizes: z.array(sizeSchema).max(10, 'No máximo 10 tamanhos.'),
  groupIds: z.array(z.uuid()).max(15),
  featured: bool,
  available: bool,
  removeImage: bool,
}).transform((d, ctx) => {
  let priceCents = 0;
  if (d.sizes.length === 0) {
    const c = parseMoney(d.price ?? '');
    if (c === null) { ctx.addIssue({ code: 'custom', path: ['price'], message: 'Informe o preço. Ex.: 25,90' }); return z.NEVER; }
    priceCents = c;
  }
  const names = new Set(d.sizes.map(s => s.name.toLowerCase()));
  if (names.size !== d.sizes.length) { ctx.addIssue({ code: 'custom', path: ['sizes'], message: 'Há tamanhos com o mesmo nome.' }); return z.NEVER; }
  return { ...d, priceCents, sizes: d.sizes.map(s => ({ id: s.id, name: s.name, priceCents: s.price })) };
});
export type ProductInput = z.output<typeof productSchema>;

export const optionItemSchema = z.object({ id: z.uuid().optional(), name: z.string().trim().min(1, 'Nome da opção.').max(60), price: money(10_000_00), available: bool });
export const optionGroupSchema = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(1, 'Informe o nome do grupo.').max(60),
  minChoices: z.coerce.number().int().min(0).max(20),
  maxChoices: z.coerce.number().int().min(1, 'O máximo precisa ser pelo menos 1.').max(20),
  items: z.array(optionItemSchema).min(1, 'Adicione pelo menos uma opção.').max(40),
}).refine(d => d.minChoices <= d.maxChoices, { path: ['minChoices'], message: 'O mínimo não pode ser maior que o máximo.' })
  .refine(d => d.minChoices <= d.items.length, { path: ['minChoices'], message: 'O mínimo é maior que o número de opções.' })
  .transform(d => ({ ...d, items: d.items.map(i => ({ id: i.id, name: i.name, priceCents: i.price, available: i.available })) }));
export type OptionGroupInput = z.output<typeof optionGroupSchema>;

/**
 * Lê campos repetidos do formulário: sizes.0.name, sizes.0.price, sizes.1.name…
 * Linhas totalmente vazias são ignoradas.
 */
export function readRows(form: FormData, prefix: string, fields: string[]): Record<string, string>[] {
  const rows = new Map<number, Record<string, string>>();
  for (const [k, v] of form.entries()) {
    const m = k.match(new RegExp(`^${prefix}\\.(\\d{1,2})\\.(\\w+)$`));
    if (!m || !fields.includes(m[2]) || typeof v !== 'string') continue;
    const i = Number(m[1]);
    rows.set(i, { ...(rows.get(i) ?? {}), [m[2]]: v });
  }
  return [...rows.entries()].sort((a, b) => a[0] - b[0]).map(([, r]) => r)
    .filter(r => Object.entries(r).some(([k, v]) => k !== 'id' && k !== 'available' && v.trim() !== ''))
    .map(r => Object.fromEntries(Object.entries(r).filter(([k, v]) => !(k === 'id' && v === ''))));
}
