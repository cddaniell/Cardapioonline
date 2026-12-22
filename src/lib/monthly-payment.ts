export const MONTHLY_PAYMENT_LABEL = {
  pendente: 'Pendente',
  confirmada: 'Pagamento confirmado',
  recebida: 'Recebida',
  vencida: 'Vencida',
  estorno_em_andamento: 'Estorno em andamento',
  estornada: 'Estornada',
  cancelada: 'Cancelada',
  divergente: 'Valor divergente',
  em_verificacao: 'Em verificação',
} as const;

export type MonthlyPaymentStatus = keyof typeof MONTHLY_PAYMENT_LABEL;
