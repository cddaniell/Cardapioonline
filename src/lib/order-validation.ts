import { z } from 'zod';
import { couponCode } from './coupon';
import { phoneSchema } from './validation';
import { parseMoney } from './money';
import { isValidCpf } from './cpf';
import { MAX_LINES, MAX_NOTES, MAX_QTY } from './cart';
import { latLngSchema } from './geo';

/**
 * Formato do pedido enviado pela vitrine. Só identifica o que o cliente escolheu:
 * preços, taxa e total são recalculados no servidor a partir do cardápio do banco.
 */
const text = (max: number) => z.string().trim().max(max, `Máximo de ${max} caracteres.`);
const opt = (max: number) => text(max).optional().transform(v => v || null);

export const selectionSchema = z.object({
  productId: z.uuid(),
  sizeId: z.uuid().nullish(),
  flavorIds: z.array(z.uuid()).max(4).optional(),
  options: z.array(z.object({ groupId: z.uuid(), itemId: z.uuid() })).max(60),
  quantity: z.number().int().min(1).max(MAX_QTY),
  notes: text(MAX_NOTES).optional().default(''),
});

export const checkoutSchema = z.object({
  idempotencyKey: z.uuid(),
  expectedTotalCents: z.number().int().min(0),
  items: z.array(selectionSchema).min(1, 'Seu carrinho está vazio.').max(MAX_LINES),
  name: z.string().trim().min(2, 'Informe seu nome.').max(80),
  phone: phoneSchema,
  fulfillment: z.enum(['entrega', 'retirada'], { error: 'Escolha entrega ou retirada.' }),
  areaId: z.uuid().nullish(),
  street: opt(160), streetNumber: opt(20), complement: opt(80), reference: opt(120),
  /** Ponto marcado no mapa pelo cliente (opcional; só vale para entrega). */
  location: latLngSchema,
  payment: z.enum(['dinheiro', 'cartao', 'pix'], { error: 'Escolha a forma de pagamento.' }),
  changeFor: z.string().optional().transform((v, ctx) => {
    if (!v || !v.trim()) return null;
    const c = parseMoney(v);
    if (c === null) { ctx.addIssue({ code: 'custom', message: 'Valor do troco inválido. Ex.: 100,00' }); return z.NEVER; }
    return c;
  }),
  notes: text(280).optional().default(''),
  loyaltyOptIn: z.literal(true).optional(),
  marketingOptIn: z.literal(true).optional(),
  coupon: couponCode.optional(),
  /** Pagar agora pelo Pix online (Asaas). O CPF vai só para o Asaas; não é guardado no pedido. */
  pixOnline: z.boolean().optional().default(false),
  cpf: z.string().optional().transform(v => (v ?? '').replace(/\D/g, '')),
}).superRefine((d, ctx) => {
  if (d.pixOnline) {
    if (d.payment !== 'pix') ctx.addIssue({ code: 'custom', path: ['payment'], message: 'O pagamento agora é só por Pix.' });
    if (!isValidCpf(d.cpf)) ctx.addIssue({ code: 'custom', path: ['cpf'], message: 'Informe um CPF válido (o banco pede para gerar o Pix).' });
  }
  if (d.fulfillment === 'entrega') {
    if (!d.areaId && !d.location) ctx.addIssue({ code: 'custom', path: ['areaId'], message: 'Escolha o bairro.' });
    if (!d.street) ctx.addIssue({ code: 'custom', path: ['street'], message: 'Informe a rua.' });
    if (!d.streetNumber) ctx.addIssue({ code: 'custom', path: ['streetNumber'], message: 'Informe o número (ou "s/n").' });
  }
});
export type CheckoutInput = z.output<typeof checkoutSchema>;
