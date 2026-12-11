/**
 * Dicas para o dono melhorar o cardápio, calculadas só com o que já está cadastrado.
 * Cada dica diz o que fazer e, quando dá, para onde ir. Sem dica, nada aparece.
 */
export interface TipProduct {
  name: string; description: string; kind: 'produto' | 'combo'; is_featured: boolean; is_available: boolean;
  image_id: string | null; group_ids: string[];
}
export interface MenuTip { id: string; tone: 'aviso' | 'dica'; title: string; text: string; href?: string; cta?: string }

const list = (names: string[]) => names.length <= 3 ? names.join(', ') : `${names.slice(0, 3).join(', ')} e mais ${names.length - 3}`;

export function menuTips(products: TipProduct[], hiddenWithProducts: string[] = []): MenuTip[] {
  const tips: MenuTip[] = [];
  if (!products.length) return tips;
  const off = products.filter(p => !p.is_available);
  if (off.length) tips.push({ id: 'esgotados', tone: 'aviso', title: `${off.length === 1 ? '1 produto está' : `${off.length} produtos estão`} como esgotado`,
    text: `${list(off.map(p => p.name))}. O cliente vê, mas não consegue pedir. Quando voltar, toque em "Esgotado" para liberar.` });
  if (hiddenWithProducts.length) tips.push({ id: 'ocultas', tone: 'aviso', title: 'Categoria oculta com produtos',
    text: `${list(hiddenWithProducts)} não aparece para o cliente. Toque no olho da categoria para mostrar.` });
  const noPhoto = products.filter(p => !p.image_id);
  if (noPhoto.length) tips.push({ id: 'fotos', tone: 'dica', title: `${noPhoto.length === 1 ? '1 produto' : `${noPhoto.length} produtos`} sem foto`,
    text: `Produto com foto chama mais atenção e vende mais. Faltam: ${list(noPhoto.map(p => p.name))}. Uma foto de celular com boa luz já resolve.` });
  const noDesc = products.filter(p => p.description.trim().length < 10);
  if (noDesc.length) tips.push({ id: 'descricao', tone: 'dica', title: `${noDesc.length === 1 ? '1 produto' : `${noDesc.length} produtos`} sem descrição`,
    text: `Conte os ingredientes e o tamanho: o cliente pergunta menos e pede mais rápido. Faltam: ${list(noDesc.map(p => p.name))}.` });
  if (products.length >= 4 && !products.some(p => p.is_featured)) tips.push({ id: 'destaques', tone: 'dica', title: 'Nenhum destaque marcado',
    text: 'Marque de 3 a 5 campeões de venda com a estrela: eles aparecem no topo do cardápio.' });
  const singles = products.filter(p => p.kind === 'produto');
  if (singles.length >= 2 && !products.some(p => p.kind === 'combo')) tips.push({ id: 'combo', tone: 'dica', title: 'Que tal um combo?',
    text: 'Lanche + bebida com um pequeno desconto aumenta o valor de cada pedido.', href: '/dashboard/cardapio/combo/novo', cta: 'Montar combo' });
  if (singles.length >= 2 && !singles.some(p => p.group_ids.length)) tips.push({ id: 'adicionais', tone: 'dica', title: 'Ofereça adicionais',
    text: 'Bacon, cheddar, ovo, molhos: cada adicional é um dinheiro a mais por pedido. Há modelos prontos para lanchonete.', href: '/dashboard/cardapio/adicionais', cta: 'Ver modelos' });
  return tips;
}
