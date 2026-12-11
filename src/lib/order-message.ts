import { formatCents } from './money';
import { PAYMENT_LABEL, type PaymentMethod } from './order-status';
import { mapsLink } from './geo';

/**
 * Mensagem do pedido para o WhatsApp da loja. Montada no servidor a partir do pedido GRAVADO
 * (nunca do que o navegador mandou). Abrir o WhatsApp não confirma o pedido: ele já está registrado.
 */
export interface MessageOrder {
  storeName: string; number: number; customerName: string; customerPhone: string | null;
  fulfillment: 'entrega' | 'retirada'; areaName: string | null; street: string | null; streetNumber: string | null; complement: string | null; reference: string | null;
  location?: { lat: number; lng: number } | null;
  paymentMethod: PaymentMethod; changeForCents: number | null; notes: string; pixPaid?: boolean;
  subtotalCents: number; deliveryFeeCents: number; totalCents: number; etaMinutes: number | null;
  items: { name: string; sizeName: string | null; quantity: number; lineTotalCents: number; notes: string; options: { optionName: string; priceCents: number }[] }[];
  trackUrl: string;
}

export function orderMessage(o: MessageOrder): string {
  const L: string[] = [];
  L.push(`*Pedido #${o.number}* – ${o.storeName}`, '');
  for (const i of o.items) {
    L.push(`${i.quantity}x ${i.name}${i.sizeName ? ` (${i.sizeName})` : ''} – ${formatCents(i.lineTotalCents)}`);
    for (const op of i.options) L.push(`   + ${op.optionName}${op.priceCents ? ` (${formatCents(op.priceCents)})` : ''}`);
    if (i.notes) L.push(`   Obs.: ${i.notes}`);
  }
  L.push('', `Subtotal: ${formatCents(o.subtotalCents)}`);
  if (o.fulfillment === 'entrega') L.push(`Entrega (${o.areaName}): ${o.deliveryFeeCents ? formatCents(o.deliveryFeeCents) : 'grátis'}`);
  L.push(`*Total: ${formatCents(o.totalCents)}*`, '');
  const pay = PAYMENT_LABEL[o.paymentMethod];
  if (o.pixPaid) L.push('Pagamento: *PAGO pelo Pix* (não cobrar na entrega)');
  else L.push(`Pagamento: ${pay}${o.paymentMethod === 'dinheiro' ? (o.changeForCents ? ` – troco para ${formatCents(o.changeForCents)}` : ' – sem troco') : ''} (na ${o.fulfillment === 'entrega' ? 'entrega' : 'retirada'})`);
  if (o.fulfillment === 'entrega') {
    L.push(`Entregar em: ${o.street}, ${o.streetNumber}${o.complement ? ` – ${o.complement}` : ''} – ${o.areaName}`);
    if (o.reference) L.push(`Referência: ${o.reference}`);
    if (o.location) L.push(`Localização no mapa: ${mapsLink(o.location.lat, o.location.lng)}`);
  } else L.push('Vou retirar na loja.');
  if (o.notes) L.push(`Observações: ${o.notes}`);
  L.push(`Nome: ${o.customerName}`, '', `Acompanhar o pedido: ${o.trackUrl}`);
  return L.join('\n');
}
