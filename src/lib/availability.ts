/**
 * O que já funciona de verdade. O site mostra "Em breve" em tudo que estiver `false`.
 * Ao entregar uma etapa, troque o valor para `true` (e atualize ROADMAP.md e CHANGELOG.md).
 */
export const AVAILABLE = {
  /** Etapa 1 (entregue): cadastro de categorias, produtos, fotos, tamanhos, adicionais e pizza no painel. */
  cadastroCardapio: true,
  /** Etapa 2 (entregue): vitrine completa para o cliente, horários e entrega por bairro. */
  cardapio: true,
  /** Etapa 3 (entregue): carrinho, checkout com conta de cliente, pedido gravado e enviado ao WhatsApp, acompanhamento por link. */
  pedidos: true,
  /** Etapa 4: painel de pedidos com som, etapas, impressão e resumo do dia. */
  painelPedidos: true,
  /** Etapa 5: taxa congelada por pedido, extrato e fatura mensal. */
  faturaTaxas: true,
  /** Etapa 6 (entregue): Pix online com split da taxa. Só aparece como disponível depois que a plataforma
   *  liga o Asaas (ASAAS_PLATFORM_WALLET_ID no servidor); antes disso o site mostra "Em breve". */
  pixOnline: !!process.env.ASAAS_PLATFORM_WALLET_ID?.trim(),
  /** PDV, cozinha, estoque de produtos e financeiro já implementados. */
  operacao: true,
  financeiro: true,
} as const;

export type Availability = keyof typeof AVAILABLE;
