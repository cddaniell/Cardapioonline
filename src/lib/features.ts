import type { Feature } from '@/server/authz/catalog';

export const FEATURE_LABELS: Record<Feature, string> = {
  produtos: 'Produtos', funcionarios: 'Funcionários', lojas: 'Lojas', whatsapp_link: 'Pedidos pelo WhatsApp (link)',
  pdv: 'PDV', cozinha: 'Tela da cozinha (KDS)', estoque: 'Estoque e ficha técnica', financeiro: 'Gestão financeira',
  relatorios_avancados: 'Relatórios avançados', impressao: 'Impressão de pedidos', whatsapp_api: 'WhatsApp Business API',
  dominio_proprio: 'Domínio próprio', automacoes: 'Automações', ia: 'Inteligência artificial', integracoes: 'Integrações externas',
  suporte_prioritario: 'Suporte prioritário', remover_marca: 'Remover a marca da plataforma', armazenamento_mb: 'Armazenamento',
};
