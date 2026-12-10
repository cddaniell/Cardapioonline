/**
 * O que já funciona de verdade. O site mostra "Em breve" em tudo que estiver `false`.
 * Ao entregar uma etapa, troque o valor para `true` (e atualize ROADMAP.md e CHANGELOG.md).
 */
export const AVAILABLE = {
  /** Etapa 1 (entregue): cadastro de categorias, produtos, fotos, tamanhos, adicionais e pizza no painel. */
  cadastroCardapio: true,
  /** Etapa 2 (entregue): vitrine completa para o cliente, horários e entrega por bairro. */
  cardapio: true,
  /** Etapa 3 (entregue): carrinho, checkout sem conta, pedido gravado e enviado ao WhatsApp, acompanhamento por link. */
  pedidos: true,
  /** Etapa 4: painel de pedidos com som, etapas, impressão e resumo do dia. */
  painelPedidos: false,
  /** Etapa 5: taxa congelada por pedido, extrato e fatura mensal. */
  faturaTaxas: false,
  /** Etapa 6: Pix online com split da taxa. */
  pixOnline: false,
  /** Depois das primeiras lojas vendendo: PDV, cozinha, estoque, financeiro. */
  operacao: false,
  financeiro: false,
} as const;

export type Availability = keyof typeof AVAILABLE;
