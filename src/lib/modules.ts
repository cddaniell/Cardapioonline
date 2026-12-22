import type { Feature, Permission } from '@/server/authz/catalog';

/**
 * Registro dos módulos do painel do estabelecimento. `phase` indica quando o módulo
 * fica operacional (ROADMAP.md). Módulos de fases futuras aparecem desabilitados,
 * com a fase indicada — nunca como páginas falsas.
 */
export interface ModuleDef { key: string; label: string; href: string; icon: string; permission: Permission; feature?: Feature; phase: number }

export const CURRENT_PHASE = 1;

export const MODULES: ModuleDef[] = [
  { key: 'visao-geral', label: 'Visão geral', href: '/dashboard', icon: 'LayoutDashboard', permission: 'loja.visualizar', phase: 1 },
  { key: 'pedidos', label: 'Pedidos', href: '/dashboard/pedidos', icon: 'ClipboardList', permission: 'pedidos.visualizar', phase: 1 },
  { key: 'pdv', label: 'PDV (balcão)', href: '/dashboard/pdv', icon: 'MonitorSmartphone', permission: 'pedidos.criar', feature: 'pdv', phase: 1 },
  { key: 'caixa', label: 'Caixa', href: '/dashboard/caixa', icon: 'Banknote', permission: 'caixa.operar', feature: 'pdv', phase: 1 },
  { key: 'cozinha', label: 'Cozinha', href: '/dashboard/cozinha', icon: 'ChefHat', permission: 'cozinha.operar', feature: 'cozinha', phase: 1 },
  { key: 'cardapio', label: 'Cardápio', href: '/dashboard/cardapio', icon: 'BookOpen', permission: 'cardapio.visualizar', phase: 1 },
  { key: 'estoque', label: 'Estoque', href: '/dashboard/estoque', icon: 'Boxes', permission: 'estoque.visualizar', feature: 'estoque', phase: 1 },
  { key: 'compras', label: 'Compras e fornecedores', href: '/dashboard/compras', icon: 'Truck', permission: 'estoque.gerenciar', feature: 'estoque', phase: 3 },
  { key: 'clientes', label: 'Clientes', href: '/dashboard/clientes', icon: 'Users', permission: 'clientes.visualizar', phase: 1 },
  { key: 'avaliacoes', label: 'Avaliações', href: '/dashboard/avaliacoes', icon: 'Star', permission: 'clientes.visualizar', phase: 1 },
  { key: 'fidelidade', label: 'Fidelidade', href: '/dashboard/fidelidade', icon: 'Gift', permission: 'marketing.gerenciar', feature: 'fidelidade', phase: 1 },
  { key: 'marketing', label: 'Campanhas', href: '/dashboard/marketing', icon: 'Megaphone', permission: 'marketing.gerenciar', feature: 'campanhas', phase: 1 },
  { key: 'financeiro', label: 'Financeiro', href: '/dashboard/financeiro', icon: 'Wallet', permission: 'financeiro.visualizar', feature: 'financeiro', phase: 1 },
  { key: 'relatorios', label: 'Relatórios', href: '/dashboard/relatorios', icon: 'BarChart3', permission: 'relatorios.exportar', phase: 1 },
  { key: 'entregas', label: 'Entregas', href: '/dashboard/entregas', icon: 'Bike', permission: 'entregas.gerenciar', phase: 1 },
  { key: 'mesas', label: 'Mesas e comandas', href: '/dashboard/mesas', icon: 'Armchair', permission: 'mesas.operar', phase: 1 },
  { key: 'funcionarios', label: 'Funcionários', href: '/dashboard/funcionarios', icon: 'UserCog', permission: 'funcionarios.gerenciar', feature: 'funcionarios', phase: 1 },
  { key: 'atendimento', label: 'Atendimento', href: '/dashboard/atendimento', icon: 'MessageCircle', permission: 'clientes.visualizar', feature: 'whatsapp_api', phase: 1 },
  { key: 'whatsapp', label: 'Robô do WhatsApp', href: '/dashboard/whatsapp', icon: 'MessageCircle', permission: 'clientes.visualizar', feature: 'whatsapp_api', phase: 1 },
  { key: 'pagamentos', label: 'Pix online', href: '/dashboard/pagamentos', icon: 'QrCode', permission: 'integracoes.gerenciar', phase: 1 },
  { key: 'integracoes', label: 'Integrações', href: '/dashboard/integracoes', icon: 'Plug', permission: 'integracoes.gerenciar', phase: 6 },
  { key: 'configuracoes', label: 'Configurações da loja', href: '/dashboard/configuracoes', icon: 'Settings', permission: 'loja.configurar', phase: 1 },
  { key: 'privacidade', label: 'Privacidade (LGPD)', href: '/dashboard/privacidade', icon: 'ShieldCheck', permission: 'loja.configurar', phase: 1 },
  { key: 'cobranca', label: 'Taxas e cobrança', href: '/dashboard/cobranca', icon: 'Percent', permission: 'assinatura.gerenciar', phase: 1 },
];
