/** Etapas do pedido, em português simples (iguais no painel e no acompanhamento do cliente). */
export const ORDER_STATUS = {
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
