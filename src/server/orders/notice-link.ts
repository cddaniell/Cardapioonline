import 'server-only';
import type { OrderStatus } from '@/lib/order-status';
import { statusMessage } from '@/lib/order-status';
import { whatsappLink } from '@/lib/text';
import { trackingToken } from './token';

/**
 * Aviso ao cliente sem a API da Meta: link oficial do WhatsApp (wa.me) com a mensagem da etapa já escrita.
 * Abre o WhatsApp do aparelho da loja; o funcionário só toca em Enviar. Balcão, mesa e pedido de teste não têm aviso.
 */
export function noticeLink(origin: string, storeName: string, o: {
  id: string; number: number; customerName: string; customerPhone: string | null; fulfillment: 'entrega' | 'retirada';
  channel?: string; isTest?: boolean; cancelReason?: string | null;
}, status: OrderStatus): string | null {
  if (!o.customerPhone || o.isTest || (o.channel && o.channel !== 'online')) return null;
  const trackUrl = `${origin}/pedido/${trackingToken(o.id)}`;
  return whatsappLink(o.customerPhone, statusMessage({ ...o, storeName, status }, trackUrl));
}
