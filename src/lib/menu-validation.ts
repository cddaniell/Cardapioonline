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

/** Preço "de" (riscado na vitrine). Vazio = sem promoção. Precisa ser maior que o preço de venda. */
function readCompareAt(raw: string | undefined, priceCents: number, ctx: z.RefinementCtx): number | null | undefined {
  if (!raw || !raw.trim()) return null;
  const c = parseMoney(raw);
  if (c === null || c > 100_000_00) { ctx.addIssue({ code: 'custom', path: ['compareAt'], message: 'Valor inválido. Ex.: 29,90' }); return undefined; }
  if (c <= priceCents) { ctx.addIssue({ code: 'custom', path: ['compareAt'], message: 'O preço "de" precisa ser maior que o preço de venda.' }); return undefined; }
  return c;
}

export const sizeSchema = z.object({ id: z.uuid().optional(), name: z.string().trim().min(1, 'Nome do tamanho.').max(40), price: money() });
export const productSchema = z.object({
  id: z.uuid().optional(),
  categoryId: z.uuid('Escolha a categoria.'),
  name: z.string().trim().min(1, 'Informe o nome.').max(80),
  description: text(500, 'Máximo de 500 caracteres.'),
  price: z.string().optional(),
  compareAt: z.string().optional(),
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
  const compareAtCents = d.sizes.length ? null : readCompareAt(d.compareAt, priceCents, ctx);
  if (compareAtCents === undefined) return z.NEVER;
  return { ...d, priceCents, compareAtCents, sizes: d.sizes.map(s => ({ id: s.id, name: s.name, priceCents: s.price })) };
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

/** Combo: preço único e etapas de escolha com produtos do cardápio (valor a mais opcional por opção). */
const comboItemSchema = z.object({ productId: z.uuid(), extra: z.string().optional() });
const comboStepSchema = z.object({
  name: z.string().trim().min(1, 'Dê um nome para a etapa. Ex.: Escolha a bebida').max(60),
  min: z.coerce.number().int().min(0).max(5).default(1),
  max: z.coerce.number().int().min(1).max(5).default(1),
  items: z.array(comboItemSchema).min(1, 'Marque pelo menos um produto em cada etapa.').max(30),
});
export const comboSchema = z.object({
  id: z.uuid().optional(),
  categoryId: z.uuid('Escolha a categoria.'),
  name: z.string().trim().min(1, 'Informe o nome do combo.').max(80),
  description: text(500, 'Máximo de 500 caracteres.'),
  price: z.string(),
  compareAt: z.string().optional(),
  steps: z.array(comboStepSchema).min(1, 'Monte pelo menos uma etapa (ex.: Escolha o lanche).').max(6, 'No máximo 6 etapas.'),
  groupIds: z.array(z.uuid()).max(15),
  featured: bool,
  available: bool,
  removeImage: bool,
}).transform((d, ctx) => {
  const priceCents = parseMoney(d.price);
  if (priceCents === null || priceCents < 1 || priceCents > 100_000_00) { ctx.addIssue({ code: 'custom', path: ['price'], message: 'Informe o preço do combo. Ex.: 29,90' }); return z.NEVER; }
  const compareAtCents = readCompareAt(d.compareAt, priceCents, ctx);
  if (compareAtCents === undefined) return z.NEVER;
  const steps = [];
  for (const [i, st] of d.steps.entries()) {
    if (st.min > st.max) { ctx.addIssue({ code: 'custom', path: ['steps', i, 'min'], message: 'O mínimo não pode ser maior que o máximo.' }); return z.NEVER; }
    if (st.min > st.items.length) { ctx.addIssue({ code: 'custom', path: ['steps', i, 'min'], message: `"${st.name}": marque pelo menos ${st.min} produto(s).` }); return z.NEVER; }
    if (new Set(st.items.map(it => it.productId)).size !== st.items.length) { ctx.addIssue({ code: 'custom', path: ['steps', i], message: 'Produto repetido na mesma etapa.' }); return z.NEVER; }
    const items = [];
    for (const it of st.items) {
      const extra = it.extra && it.extra.trim() ? parseMoney(it.extra) : 0;
      if (extra === null || extra > 10_000_00) { ctx.addIssue({ code: 'custom', path: ['steps', i], message: 'Valor a mais inválido. Ex.: 2,00' }); return z.NEVER; }
      items.push({ productId: it.productId, extraCents: extra });
    }
    steps.push({ name: st.name, min: st.min, max: st.max, items });
  }
  return { ...d, priceCents, compareAtCents, steps };
});
export type ComboInput = z.output<typeof comboSchema>;

/** Reajuste de preços em massa. Percentual vira centésimos de % (10,5% → 1050); valor vira centavos. */
export const bulkPriceSchema = z.object({
  categoryId: z.string().optional().transform(v => v || null).pipe(z.uuid().nullable()),
  direction: z.enum(['aumentar', 'diminuir'], { error: 'Escolha aumentar ou diminuir.' }),
  mode: z.enum(['percentual', 'valor'], { error: 'Escolha percentual ou valor.' }),
  amount: z.string(),
}).transform((d, ctx) => {
  const n = Number(d.amount.trim().replace(/\./g, '').replace(',', '.'));
  if (!Number.isFinite(n) || n <= 0) { ctx.addIssue({ code: 'custom', path: ['amount'], message: 'Informe um valor maior que zero.' }); return z.NEVER; }
  if (d.mode === 'percentual' && (n > 300 || (d.direction === 'diminuir' && n >= 100))) { ctx.addIssue({ code: 'custom', path: ['amount'], message: 'Percentual fora do limite (até 300% para aumentar, menos de 100% para diminuir).' }); return z.NEVER; }
  if (d.mode === 'valor' && n > 1000) { ctx.addIssue({ code: 'custom', path: ['amount'], message: 'Use até R$ 1.000,00 por vez.' }); return z.NEVER; }
  return { categoryId: d.categoryId, direction: d.direction, mode: d.mode, amount: Math.round(n * 100) };
});
