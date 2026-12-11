import { z } from 'zod';
import { selectionSchema } from './order-validation';
import { parseMoney } from './money';
import { MAX_LINES } from './cart';

/**
 * Formatos do PDV (balcão) e das comandas. Só identificam o que foi escolhido:
 * preços e totais são recalculados no servidor com o cardápio do banco.
 */
const changeFor = z.string().optional().transform((v, ctx) => {
  if (!v || !v.trim()) return null;
  const c = parseMoney(v);
  if (c === null) { ctx.addIssue({ code: 'custom', message: 'Valor do troco inválido. Ex.: 100,00' }); return z.NEVER; }
  return c;
});
const payment = z.enum(['dinheiro', 'cartao', 'pix'], { error: 'Escolha a forma de pagamento.' });
const items = z.array(selectionSchema).min(1, 'Adicione pelo menos um item.').max(MAX_LINES);

export const counterSaleSchema = z.object({
  idempotencyKey: z.uuid(),
  expectedTotalCents: z.number().int().min(0),
  items,
  customerName: z.string().trim().max(80).optional().transform(v => v && v.length >= 2 ? v : 'Cliente no balcão'),
  phone: z.string().optional().transform((v, ctx) => {
    const d = (v ?? '').replace(/\D/g, '');
    if (!d) return null;
    if (d.length < 10 || d.length > 13) { ctx.addIssue({ code: 'custom', message: 'Telefone com DDD (ou deixe em branco).' }); return z.NEVER; }
    return d;
  }),
  payment, changeFor,
  notes: z.string().trim().max(280).optional().default(''),
  /** Manda para a fila de Pedidos (preparo). Sem isso, a venda já sai concluída. */
  sendToKitchen: z.boolean().optional().default(false),
});
export type CounterSaleInput = z.output<typeof counterSaleSchema>;

export const addToTabSchema = z.object({ orderId: z.uuid(), items });
export const closeTabSchema = z.object({ orderId: z.uuid(), payment, changeFor });
export const tablesSchema = z.array(z.object({ id: z.uuid().optional(), name: z.string().trim().min(1, 'Dê um nome para cada mesa.').max(40) })).max(200, 'Limite de 200 mesas.');
