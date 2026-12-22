/** Espelho tipado das permissões e recursos gravados nas migrations 0003. */
export const PERMISSIONS = [
  'loja.visualizar', 'loja.configurar', 'loja.publicar', 'cardapio.visualizar', 'cardapio.editar', 'precos.alterar',
  'pedidos.visualizar', 'pedidos.criar', 'pedidos.atualizar_status', 'pedidos.cancelar', 'descontos.aplicar',
  'cozinha.operar', 'entregas.minhas', 'entregas.gerenciar', 'mesas.operar', 'estoque.visualizar', 'estoque.gerenciar',
  'caixa.operar', 'caixa.fechar', 'financeiro.visualizar', 'financeiro.gerenciar', 'clientes.visualizar',
  'clientes.exportar', 'marketing.gerenciar', 'relatorios.exportar', 'funcionarios.gerenciar',
  'integracoes.gerenciar', 'assinatura.gerenciar', 'auditoria.visualizar',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const FEATURES = [
  'produtos', 'funcionarios', 'lojas', 'whatsapp_link', 'pdv', 'cozinha', 'estoque', 'financeiro',
  'relatorios_avancados', 'impressao', 'whatsapp_api', 'dominio_proprio', 'automacoes', 'ia', 'integracoes',
  'suporte_prioritario', 'remover_marca', 'armazenamento_mb', 'fidelidade', 'campanhas',
] as const;
export type Feature = (typeof FEATURES)[number];
