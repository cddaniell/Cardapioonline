import { formatCents } from './money';
import { formatPhone } from './text';

/** Rota no Waze até o ponto marcado. */
export function wazeLink(lat: number, lng: number) {
  return `https://waze.com/ul?ll=${lat},${lng}&navigate=yes`;
}

/** Link do mapa: ponto marcado pelo cliente ou, sem ele, busca pelo endereço. */
export function routeLink(location: { lat: number; lng: number } | null, addressParts: (string | null | undefined)[]) {
  return location
    ? `https://www.google.com/maps/dir/?api=1&destination=${location.lat},${location.lng}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addressParts.filter(Boolean).join(', '))}`;
}

export interface CourierOrder {
  number: number; customerName: string; customerPhone: string | null;
  address: string; areaName: string | null; reference: string | null; city?: string | null;
  location: { lat: number; lng: number } | null;
  totalCents: number; pixPaid: boolean; paymentLabel: string; changeForCents: number | null;
}

/** Mensagem pronta para mandar ao entregador pelo WhatsApp: endereço, rota e quanto cobrar. */
export function courierText(o: CourierOrder): string {
  const lines = [
    `🛵 *Entrega do pedido #${o.number}*`,
    `👤 ${o.customerName}${o.customerPhone ? ` · ${formatPhone(o.customerPhone)}` : ''}`,
    `📍 ${o.address}${o.areaName ? ` – ${o.areaName}` : ''}`,
    o.reference ? `🔎 Referência: ${o.reference}` : '',
    `🗺️ Rota: ${routeLink(o.location, [o.address, o.areaName, o.city])}`,
    o.location ? `🚗 Waze: ${wazeLink(o.location.lat, o.location.lng)}` : '(cliente não marcou o ponto no mapa)',
    o.pixPaid ? '✅ *Já pago no Pix – não cobrar*'
      : `💰 Cobrar *${formatCents(o.totalCents)}* · ${o.paymentLabel}${o.changeForCents ? ` · levar troco para ${formatCents(o.changeForCents)}` : ''}`,
  ];
  return lines.filter(Boolean).join('\n');
}
