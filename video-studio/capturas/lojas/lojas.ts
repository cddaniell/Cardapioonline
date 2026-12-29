/**
 * Lojas FICTÍCIAS, uma por categoria, para os vídeos em que cada ramo se reconhece. Uso: DEMO_LOJA=acaiteria bash capturas/capturar.sh gravar
 * Categoria nova: acrescente uma loja aqui (com ilustração própria em public/img/ilustracoes) e um briefing cat-<categoria>.json.
 */
type Fundo = [de: string, para: string];
export interface Loja {
  slug: string; nome: string; segmento: string; descricao: string; cor: string; ilu: string;
  capa: { linhas: [string, string]; selo: string; fundo: Fundo; realce: string };
  tamanhos?: [nome: string, mais: number][];
  grupos: { nome: string; min: number; max: number; itens: [nome: string, centavos: number][] }[];
  cardapio: { nome: string; montavel?: boolean; itens: [nome: string, descricao: string, centavos: number, ilu: string, fundo: Fundo, estoque: [number, number]][] }[];
  gravar: { secao: string; produto: RegExp; passos: string[] };
  /** Conversa simulada com a IA do WhatsApp. Só fatos desta loja fictícia. */
  conversa?: { cliente: string; ia: string; acao: 'responder' | 'cardapio' | 'atendente' }[];
}
const BEBIDAS: Loja['cardapio'][number] = { nome: 'Bebidas', itens: [['Refrigerante 350 ml', 'Lata bem gelada.', 700, 'bebida', ['#ffd58a', '#c4681a'], [60, 24]], ['Suco de laranja', 'Natural, feito na hora.', 990, 'bebida', ['#ffe3a3', '#d98a1f'], [18, 6]]] };

export const LOJAS: Record<string, Loja> = {
  hamburgueria: {
    slug: 'burger-modelo', nome: 'Burger Modelo', segmento: 'Hamburgueria', descricao: 'Hambúrguer na brasa, montado do seu jeito.', cor: '#C2410C', ilu: 'hamburguer',
    capa: { linhas: ['Na brasa.', 'Do seu jeito.'], selo: 'Hambúrguer artesanal', fundo: ['#3a1a0a', '#120a06'], realce: '#FF8A3D' },
    grupos: [{ nome: 'Ponto da carne', min: 1, max: 1, itens: [['Ao ponto', 0], ['Bem passado', 0]] }, { nome: 'Turbine seu lanche', min: 0, max: 3, itens: [['Bacon', 500], ['Cheddar extra', 400], ['Ovo', 300]] }],
    cardapio: [
      { nome: 'Hambúrgueres', montavel: true, itens: [['X-Burger da Casa', 'Pão brioche, carne na brasa, queijo, alface e tomate.', 2890, 'hamburguer', ['#ff8a3d', '#8a2f06'], [42, 10]], ['Duplo Cheddar', 'Duas carnes, cheddar cremoso e cebola crocante.', 3690, 'hamburguer', ['#ffc067', '#b3500d'], [28, 10]], ['Smash da Brasa', 'Carne prensada na chapa, queijo e molho da casa.', 2490, 'hamburguer', ['#5a4636', '#17110d'], [8, 10]]] }, BEBIDAS],
    gravar: { secao: 'Hambúrgueres', produto: /^X-Burger da Casa/, passos: ['Ao ponto', 'Bacon'] },
    conversa: [
      { cliente: 'Boa noite! Vocês entregam no Centro?', ia: 'Boa noite! Entregamos no Centro, sim 😄 A taxa é R$ 6,00 e leva uns 40 minutos.', acao: 'responder' },
      { cliente: 'Quero um lanche com bastante cheddar. Qual você indica?', ia: 'Vai de Duplo Cheddar! Duas carnes, cheddar cremoso e cebola crocante, por R$ 36,90.', acao: 'responder' },
      { cliente: 'Fechou! Como eu peço?', ia: 'É só montar pelo cardápio. O pedido cai direto na loja 👇', acao: 'cardapio' },
    ],
  },
  acaiteria: {
    slug: 'acai-modelo', nome: 'Açaí Modelo', segmento: 'Açaíteria', descricao: 'Açaí cremoso, montado com os adicionais que você escolher.', cor: '#7E22CE', ilu: 'acai',
    capa: { linhas: ['Monte o seu', 'do seu jeito'], selo: 'Açaí na tigela', fundo: ['#4a1259', '#1b0722'], realce: '#F5C542' },
    tamanhos: [['300 ml', 0], ['500 ml', 500], ['700 ml', 1000]],
    grupos: [{ nome: 'Adicionais', min: 0, max: 4, itens: [['Leite em pó', 200], ['Granola', 200], ['Banana', 150], ['Leite condensado', 200]] }],
    cardapio: [
      { nome: 'Açaí', montavel: true, itens: [['Açaí tradicional', 'Açaí cremoso batido na hora.', 1400, 'acai', ['#c77ae0', '#5b1a73'], [36, 10]], ['Açaí com banana', 'Açaí, banana e granola.', 1600, 'acai', ['#f7c76b', '#a8571c'], [7, 10]], ['Açaí com morango', 'Açaí, morango e leite condensado.', 1700, 'acai', ['#f58aa8', '#8f1d45'], [22, 10]]] }, BEBIDAS],
    gravar: { secao: 'Açaí', produto: /^Açaí tradicional/, passos: ['500 ml', 'Leite em pó', 'Granola'] },
    conversa: [
      { cliente: 'Oi! Vocês entregam no Centro?', ia: 'Oi! Entregamos no Centro, sim 😄 A taxa é R$ 6,00 e leva uns 40 minutos.', acao: 'responder' },
      { cliente: 'Tem açaí com morango?', ia: 'Tem! Açaí com morango e leite condensado, a partir de R$ 17,00 no de 300 ml.', acao: 'responder' },
      { cliente: 'Quero! Como eu peço?', ia: 'É só montar o seu pelo cardápio. O pedido cai direto na loja 👇', acao: 'cardapio' },
    ],
  },
  marmitaria: {
    slug: 'marmita-modelo', nome: 'Marmita Modelo', segmento: 'Marmitaria', descricao: 'Comida caseira, feita todo dia, no almoço e no jantar.', cor: '#15803D', ilu: 'marmita',
    capa: { linhas: ['Comida caseira', 'todo dia'], selo: 'Almoço e jantar', fundo: ['#14431f', '#071a0c'], realce: '#FFC857' },
    tamanhos: [['Pequena', 0], ['Média', 400], ['Grande', 800]],
    grupos: [{ nome: 'Escolha a carne', min: 1, max: 1, itens: [['Bife acebolado', 0], ['Frango grelhado', 0], ['Carne de panela', 200]] }, { nome: 'Complementos', min: 0, max: 2, itens: [['Ovo frito', 200], ['Salada extra', 300]] }],
    cardapio: [
      { nome: 'Marmitas do dia', montavel: true, itens: [['Marmita completa', 'Arroz, feijão, farofa, salada e a carne que você escolher.', 1800, 'marmita', ['#ffd27a', '#b8691a'], [45, 10]], ['Marmita fitness', 'Arroz integral, legumes, salada e carne grelhada.', 2100, 'marmita', ['#a7d98a', '#2f6b2a'], [19, 8]], ['Marmita da casa', 'Arroz, feijão tropeiro, couve e carne.', 2000, 'marmita', ['#ff9d6b', '#93340f'], [6, 10]]] }, BEBIDAS],
    gravar: { secao: 'Marmitas do dia', produto: /^Marmita completa/, passos: ['Média', 'Frango grelhado'] },
  },
  cafeteria: {
    slug: 'cafe-modelo', nome: 'Café Modelo', segmento: 'Cafeteria', descricao: 'Bolos, pudins e bebidas para o café da tarde.', cor: '#92400E', ilu: 'sobremesa',
    capa: { linhas: ['Hora do café', 'com bolo'], selo: 'Bolos e doces', fundo: ['#4a2a1a', '#1a0e08'], realce: '#F2B872' },
    grupos: [{ nome: 'Cobertura', min: 0, max: 1, itens: [['Calda de chocolate', 200], ['Calda de caramelo', 200], ['Doce de leite', 300]] }],
    cardapio: [
      { nome: 'Bolos e doces', montavel: true, itens: [['Bolo de chocolate', 'Fatia bem servida, massa fofinha.', 1490, 'sobremesa', ['#f7c9a0', '#8d4a2a'], [24, 6]], ['Pudim de leite', 'Fatia com calda de caramelo.', 1190, 'sobremesa', ['#ffd58a', '#c4681a'], [15, 6]], ['Combo da tarde', 'Bolo de chocolate e pudim de leite.', 2390, 'sobremesa', ['#6b4a3a', '#1c120d'], [5, 6]]] }, BEBIDAS],
    gravar: { secao: 'Bolos e doces', produto: /^Bolo de chocolate/, passos: ['Calda de chocolate'] },
  },
};
