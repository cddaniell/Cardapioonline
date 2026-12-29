import { alertText } from './order-alert-text';
/** Etapas do pedido, em português simples (iguais no painel e no acompanhamento do cliente). */
export const ORDER_STATUS = {
  aguardando_pagamento: 'Aguardando pagamento',
  novo: 'Recebido',
  confirmado: 'Confirmado',
  em_preparo: 'Em preparo',
  pronto: 'Pronto',
  saiu_entrega: 'Saiu para entrega',
  pronto_retirada: 'Pronto para retirar',
  concluido: 'Concluído',
  cancelado: 'Cancelado',
} as const;
export type OrderStatus = keyof typeof ORDER_STATUS;
export const PAYMENT_LABEL = { dinheiro: 'Dinheiro', cartao: 'Cartão', pix: 'Pix' } as const;
export type PaymentMethod = keyof typeof PAYMENT_LABEL;

/** Passos mostrados ao cliente, conforme entrega ou retirada. */
export const trackingSteps = (fulfillment: 'entrega' | 'retirada'): OrderStatus[] =>
  fulfillment === 'entrega' ? ['novo', 'confirmado', 'em_preparo', 'saiu_entrega', 'concluido'] : ['novo', 'confirmado', 'em_preparo', 'pronto_retirada', 'concluido'];

export const FINAL_STATUSES: readonly OrderStatus[] = ['concluido', 'cancelado'];
export const isFinal = (s: OrderStatus) => FINAL_STATUSES.includes(s);

/**
 * Próximos passos permitidos no painel (sem contar o cancelamento, que é separado e exige motivo).
 * O pedido online pula "pronto": do preparo vai direto para "saiu para entrega" ou "pronto para retirar".
 * "pronto" continua aceito para pedidos que chegarem nele (ex.: futura tela da cozinha).
 */
export function nextStatuses(status: OrderStatus, fulfillment: 'entrega' | 'retirada'): OrderStatus[] {
  const out = fulfillment === 'entrega' ? 'saiu_entrega' : 'pronto_retirada';
  switch (status) {
    case 'novo': return ['confirmado'];
    case 'confirmado': return ['em_preparo'];
    case 'em_preparo': case 'pronto': return [out];
    case 'saiu_entrega': case 'pronto_retirada': return ['concluido'];
    default: return [];
  }
}

/** Texto do botão que leva ao próximo passo (verbo, para ficar claro o que o toque faz). */
export const ACTION_LABEL: Partial<Record<OrderStatus, string>> = {
  confirmado: 'Confirmar pedido',
  em_preparo: 'Começar preparo',
  saiu_entrega: 'Saiu para entrega',
  pronto_retirada: 'Pronto para retirar',
  concluido: 'Concluir',
};

/** Minutos sem confirmação a partir dos quais o pedido é considerado parado. */
export const STALE_MINUTES = 10;
export const isStale = (status: OrderStatus, createdAt: Date, now: Date) =>
  status === 'novo' && now.getTime() - createdAt.getTime() >= STALE_MINUTES * 60_000;

/** Mensagem curta para avisar o cliente pelo WhatsApp sobre a situação do pedido. */
export function statusMessage(o: { customerName: string; number: number; storeName: string; status: OrderStatus; fulfillment: 'entrega' | 'retirada'; cancelReason?: string | null }, trackUrl: string): string {
  const first = o.customerName.trim().split(/\s+/)[0];
  // Mesmas mensagens profissionais dos avisos automáticos; o texto antigo fica só para as etapas que elas não cobrem.
  const pro = alertText(o.status, { firstName: first, storeName: o.storeName, number: o.number, fulfillment: o.fulfillment, trackUrl, cancelReason: o.cancelReason });
  if (pro) return pro;
  const what: Record<OrderStatus, string> = {
    aguardando_pagamento: 'está aguardando o pagamento do Pix',
    novo: 'foi recebido',
    confirmado: 'foi confirmado',
    em_preparo: 'está sendo preparado',
    pronto: o.fulfillment === 'entrega' ? 'está pronto e aguarda a saída para entrega' : 'está pronto',
    saiu_entrega: 'saiu para entrega',
    pronto_retirada: 'está pronto para retirar',
    concluido: 'foi concluído. Obrigado pela preferência',
    cancelado: `foi cancelado${o.cancelReason ? `. Motivo: ${o.cancelReason}` : ''}`,
  };
  return `Olá, ${first}! Seu pedido #${o.number} em ${o.storeName} ${what[o.status]}.\n\nAcompanhe: ${trackUrl}`;
}

/** Cor da etiqueta de situação no painel. */
export const statusTone = (s: OrderStatus): 'success' | 'warning' | 'danger' | 'brand' =>
  s === 'novo' ? 'warning' : s === 'cancelado' ? 'danger' : s === 'concluido' ? 'success' : 'brand';
