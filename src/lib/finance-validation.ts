import { z } from 'zod';
import { parseMoney } from './money';

export const EXPENSE_CATEGORIES = {
  insumos: 'Insumos e ingredientes', embalagens: 'Embalagens', aluguel: 'Aluguel', salarios: 'Salários e diárias',
  contas: 'Água, luz, gás, internet', impostos: 'Impostos e taxas', manutencao: 'Manutenção', marketing: 'Marketing',
  entregadores: 'Entregadores', outros: 'Outros',
} as const;
export type ExpenseCategory = keyof typeof EXPENSE_CATEGORIES;
const CATS = Object.keys(EXPENSE_CATEGORIES) as [ExpenseCategory, ...ExpenseCategory[]];

const date = (msg: string) => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, msg).refine(v => {
  const d = new Date(`${v}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v && v >= '2000-01-01' && v <= '2100-12-31';
}, msg);

/** Despesa (conta a pagar). Valor em reais no formulário, gravado em centavos. */
export const expenseSchema = z.object({
  id: z.uuid().optional().or(z.literal('').transform(() => undefined)),
  description: z.string().trim().min(2, 'Descreva a despesa. Ex.: Pão de hambúrguer').max(120, 'Use até 120 letras.'),
  category: z.enum(CATS, { error: 'Escolha a categoria.' }),
  amount: z.string().transform((v, ctx) => {
    const c = parseMoney(v ?? '');
    if (c === null || c < 1 || c > 100_000_000) { ctx.addIssue({ code: 'custom', message: 'Informe o valor. Ex.: 150,00' }); return z.NEVER; }
    return c;
  }),
  dueDate: date('Informe o vencimento (ou a data da compra).'),
  paid: z.union([z.literal('on'), z.literal('1'), z.literal('true')]).optional().transform(v => !!v),
  paidOn: z.string().optional(),
}).transform((d, ctx) => {
  let paidOn: string | null = null;
  if (d.paid) {
    const p = (d.paidOn ?? '').trim() || d.dueDate;
    if (!date('').safeParse(p).success) { ctx.addIssue({ code: 'custom', path: ['paidOn'], message: 'Data de pagamento inválida.' }); return z.NEVER; }
    paidOn = p;
  }
  return { id: d.id, description: d.description, category: d.category, amountCents: d.amount, dueDate: d.dueDate, paidOn };
});
export type ExpenseInput = z.output<typeof expenseSchema>;
