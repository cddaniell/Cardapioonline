/**
 * NextMenu Design System: identidade oficial da plataforma, num lugar só.
 * Cores também ficam em src/app/globals.css (variáveis --color-*). Arquivos em public/brand e public/icons.
 * O nome exibido continua editável pelo superadministrador (platform_settings.marca).
 */
export const BRAND = {
  nome: 'NextMenu',
  slogan: 'O próximo nível do seu negócio.',
  titulo: 'NextMenu — Plataforma de Cardápio Digital e Gestão de Estabelecimentos',
  descricao: 'Transforme a gestão do seu estabelecimento com a NextMenu. Cardápio digital, pedidos, vendas, pagamentos e automação em uma única plataforma.',
  cores: { laranja: '#FF641C', preto: '#101010', branco: '#FFFFFF', grafite: '#242424' },
  arquivos: {
    simbolo: '/brand/nextmenu-symbol.png',
    simboloSvg: '/brand/nextmenu-symbol.svg',
    logoEscuro: '/brand/nextmenu-logo.svg',
    logoClaro: '/brand/nextmenu-logo-light.svg',
    compartilhar: '/brand/nextmenu-compartilhar.jpg',
  },
} as const;

/** Nomes comerciais dos módulos que já existem. */
export const PRODUCTS = {
  gestao: 'NextMenu Gestão',
  digital: 'NextMenu Digital',
  pay: 'NextMenu Pay',
  ai: 'NextMenu AI',
  delivery: 'NextMenu Delivery',
  pos: 'NextMenu POS',
} as const;
