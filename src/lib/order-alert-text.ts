import type { OrderStatus } from './order-status';

export interface AlertData {
  firstName: string; storeName: string; number: number; fulfillment: 'entrega' | 'retirada';
  trackUrl: string; cancelReason?: string | null;
}

/** Etapas que a loja pode ligar ou desligar (cada uma é um aviso diferente). */
export const ALERT_EVENTS = ['confirmado', 'em_preparo', 'pronto', 'saiu_entrega', 'pronto_retirada', 'concluido', 'cancelado'] as const;
export type AlertEvent = (typeof ALERT_EVENTS)[number];
export const ALERT_EVENT_LABEL: Record<AlertEvent, string> = {
  confirmado: 'Pedido confirmado', em_preparo: 'Em preparo', pronto: 'Pedido pronto (entrega)',
  saiu_entrega: 'Saiu para entrega', pronto_retirada: 'Pronto para retirada', concluido: 'Pedido concluído', cancelado: 'Pedido cancelado',
};

/** Nome curto e seguro para a mensagem (sem quebra de linha nem asterisco do WhatsApp). */
const clean = (s: string, max: number) => s.replace(/[\r\n*_~`]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

/**
 * Mensagem do aviso de cada etapa. Só usa dados reais do pedido: sem prazo, endereço ou valor inventado.
 * Partes sem informação somem.
 */
export function alertText(status: OrderStatus, d: AlertData): string | null {
  const nome = clean(d.firstName, 40) || 'cliente';
  const loja = clean(d.storeName, 60);
  const n = `#${d.number}`;
  const link = d.trackUrl;
  const parts: Partial<Record<OrderStatus, string[]>> = {
    novo: [`Olá, ${nome}! 👋`, `Recebemos seu pedido ${n} na ${loja}.`, 'Estamos aguardando a confirmação da nossa equipe.', `Acompanhe seu pedido:\n${link}`],
    confirmado: ['✅ *Pedido confirmado!*', `${nome}, a ${loja} confirmou seu pedido ${n}.`, 'Assim que começarmos o preparo, avisaremos você por aqui.', `Acompanhe:\n${link}`],
    em_preparo: ['👨‍🍳 *Já estamos preparando seu pedido!*', `${nome}, seu pedido ${n} está sendo preparado pela equipe da ${loja}.`, `Acompanhe o andamento:\n${link}`],
    pronto: d.fulfillment === 'entrega'
      ? ['🍽️ *Seu pedido ficou pronto!*', `${nome}, seu pedido ${n} da ${loja} está pronto e aguardando a saída para entrega.`, 'Avisaremos assim que estiver a caminho.', link]
      : ['📦 *Seu pedido está pronto!*', `${nome}, seu pedido ${n} da ${loja} está pronto.`, link],
    saiu_entrega: ['🛵 *Seu pedido está a caminho!*', `${nome}, o pedido ${n} da ${loja} saiu para entrega.`, 'Fique de olho no celular para facilitar o recebimento.', `Acompanhe:\n${link}`],
    pronto_retirada: ['📦 *Seu pedido está pronto para retirada!*', `${nome}, você já pode retirar seu pedido ${n} na ${loja}.`, link],
    concluido: ['✅ *Pedido concluído!*', `${nome}, agradecemos por escolher a ${loja}.`, 'Esperamos que aproveite seu pedido! ❤️'],
    cancelado: [`Olá, ${nome}.`, `Seu pedido ${n} da ${loja} foi cancelado.`, d.cancelReason ? `Motivo: ${clean(d.cancelReason, 200)}` : '', `Acompanhe os detalhes:\n${link}`],
  };
  const p = parts[status];
  if (!p) return null;
  // Retirada não recebe "saiu para entrega"; entrega não recebe "pronto para retirada".
  if (status === 'saiu_entrega' && d.fulfillment !== 'entrega') return null;
  if (status === 'pronto_retirada' && d.fulfillment !== 'retirada') return null;
  return p.filter(Boolean).join('\n\n');
}
