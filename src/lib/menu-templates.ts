/**
 * Modelos prontos de adicionais para lanchonete. Viram grupos comuns: o dono muda nomes e preços depois.
 * Preços são sugestões em centavos.
 */
export const OPTION_TEMPLATES = {
  adicionais: { name: 'Adicionais', min: 0, max: 6, hint: 'Bacon, ovo, cheddar, hambúrguer extra...', items: [
    { name: 'Bacon', priceCents: 400 }, { name: 'Ovo', priceCents: 200 }, { name: 'Cheddar', priceCents: 300 },
    { name: 'Hambúrguer extra', priceCents: 700 }, { name: 'Queijo extra', priceCents: 250 }, { name: 'Calabresa', priceCents: 300 },
  ] },
  ponto: { name: 'Ponto da carne', min: 1, max: 1, hint: 'Mal passado, ao ponto, bem passado', items: [
    { name: 'Mal passado', priceCents: 0 }, { name: 'Ao ponto', priceCents: 0 }, { name: 'Bem passado', priceCents: 0 },
  ] },
  retirar: { name: 'Retirar ingredientes', min: 0, max: 6, hint: 'Sem cebola, sem tomate...', items: [
    { name: 'Sem cebola', priceCents: 0 }, { name: 'Sem tomate', priceCents: 0 }, { name: 'Sem alface', priceCents: 0 },
    { name: 'Sem maionese', priceCents: 0 }, { name: 'Sem picles', priceCents: 0 }, { name: 'Sem molho', priceCents: 0 },
  ] },
  molhos: { name: 'Molhos', min: 0, max: 3, hint: 'Maionese da casa, barbecue, mostarda...', items: [
    { name: 'Maionese da casa', priceCents: 0 }, { name: 'Barbecue', priceCents: 0 }, { name: 'Mostarda e mel', priceCents: 0 },
    { name: 'Ketchup', priceCents: 0 }, { name: 'Molho especial', priceCents: 150 },
  ] },
  turbinar: { name: 'Turbine seu lanche', min: 0, max: 2, hint: 'Batata e bebida para acompanhar', items: [
    { name: 'Batata frita pequena', priceCents: 800 }, { name: 'Refrigerante lata', priceCents: 600 },
  ] },
  pao: { name: 'Tipo de pão', min: 1, max: 1, hint: 'Brioche, australiano, tradicional', items: [
    { name: 'Tradicional', priceCents: 0 }, { name: 'Brioche', priceCents: 200 }, { name: 'Australiano', priceCents: 200 },
  ] },
} as const;
export type OptionTemplateKey = keyof typeof OPTION_TEMPLATES;
export const OPTION_TEMPLATE_KEYS = Object.keys(OPTION_TEMPLATES) as OptionTemplateKey[];
