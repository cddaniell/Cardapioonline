import { z } from 'zod';
import { selectionSchema } from './order-validation';
import { parseMoney } from './money';
import { MAX_LINES } from './cart';

/**
 * Formatos da edição de pedido pela loja. Todo formulário manda o pedido (`id`) e a versão que a pessoa
 * via (`version`): se outra pessoa salvou antes, o servidor recusa em vez de sobrescrever.
 * Preços dos itens novos são recalculados no servidor com o cardápio do banco.
 */
const money = (label: string) => z.string().optional().transform((v, ctx) => {
  if (!v || !v.trim()) return 0;
  const c = parseMoney(v);
  if (c === null || c > 10_000_00) { ctx.addIssue({ code: 'custom', message: `${label} inválido. Ex.: 5,00` }); return z.NEVER; }
  return c;
});
const base = { id: z.uuid(), version: z.coerce.number().int().min(1) };

export const editQuantitySchema = z.object({ ...base, itemId: z.uuid(), quantity: z.coerce.number().int().min(0).max(50, 'Até 50 unidades por item.') });
export const editItemNoteSchema = z.object({ ...base, itemId: z.uuid(), notes: z.string().trim().max(140, 'Use até 140 caracteres.') });
export const editAddItemsSchema = z.object({ ...base, items: z.array(selectionSchema).min(1, 'Escolha pelo menos um item.').max(MAX_LINES) });
export const editValuesSchema = z.object({
  ...base,
  discount: money('Desconto'), surcharge: money('Acréscimo'),
  /** Só para entrega. Vazio = mantém a taxa atual. */
  deliveryFee: z.string().optional().transform((v, ctx) => {
    if (!v || !v.trim()) return null;
    const c = parseMoney(v);
    if (c === null || c > 1000_00) { ctx.addIssue({ code: 'custom', message: 'Taxa de entrega inválida. Ex.: 5,00' }); return z.NEVER; }
    return c;
  }),
  reason: z.string().trim().min(3, 'Escreva o motivo (fica no histórico do pedido).').max(200, 'Use até 200 caracteres.'),
});
export const editPaymentSchema = z.object({
  ...base,
  payment: z.enum(['dinheiro', 'cartao', 'pix'], { error: 'Escolha a forma de pagamento.' }),
  changeFor: z.string().optional().transform((v, ctx) => {
    if (!v || !v.trim()) return null;
    const c = parseMoney(v);
    if (c === null) { ctx.addIssue({ code: 'custom', message: 'Valor do troco inválido. Ex.: 100,00' }); return z.NEVER; }
    return c;
  }),
});
export const editAddressSchema = z.object({
  ...base,
  street: z.string().trim().min(3, 'Informe a rua.').max(160),
  streetNumber: z.string().trim().min(1, 'Informe o número.').max(20),
  complement: z.string().trim().max(80).optional().transform(v => v || null),
  reference: z.string().trim().max(120).optional().transform(v => v || null),
});
export const editCustomerSchema = z.object({
  ...base,
  name: z.string().trim().min(2, 'Informe o nome (2 letras ou mais).').max(80),
  phone: z.string().optional().transform((v, ctx) => {
    const d = (v ?? '').replace(/\D/g, '');
    if (!d) return null;
    if (d.length < 10 || d.length > 13) { ctx.addIssue({ code: 'custom', message: 'Telefone com DDD.' }); return z.NEVER; }
    return d;
  }),
  notes: z.string().trim().max(280, 'Use até 280 caracteres.').optional().default(''),
});

export type EditValues = z.output<typeof editValuesSchema>;
export type EditPayment = z.output<typeof editPaymentSchema>;
export type EditAddress = z.output<typeof editAddressSchema>;
export type EditCustomer = z.output<typeof editCustomerSchema>;
