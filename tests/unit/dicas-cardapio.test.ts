import { describe, expect, it } from 'vitest';
import { menuTips, type TipProduct } from '@/lib/menu-tips';

const p = (o: Partial<TipProduct> = {}): TipProduct => ({
  name: 'X-Burguer', description: 'Pão, carne 150 g e queijo.', kind: 'produto', is_featured: true, is_available: true,
  image_id: 'img', group_ids: ['g'], ...o,
});

describe('dicas do cardápio', () => {
  it('cardápio vazio ou completo não mostra dica', () => {
    expect(menuTips([])).toEqual([]);
    expect(menuTips([p(), p({ name: 'Coca' }), p({ name: 'Combo', kind: 'combo' })])).toEqual([]);
  });

  it('avisa esgotados e categoria oculta antes das dicas', () => {
    const tips = menuTips([p({ is_available: false }), p({ name: 'Coca', kind: 'combo' })], ['Bebidas']);
    expect(tips.slice(0, 2).map(t => [t.id, t.tone])).toEqual([['esgotados', 'aviso'], ['ocultas', 'aviso']]);
    expect(tips[0].text).toContain('X-Burguer');
  });

  it('aponta fotos, descrições, destaques, combo e adicionais que faltam', () => {
    const items = ['A', 'B', 'C', 'D', 'E'].map(name => p({ name, image_id: null, description: '', is_featured: false, group_ids: [] }));
    const tips = menuTips(items);
    expect(tips.map(t => t.id)).toEqual(['fotos', 'descricao', 'destaques', 'combo', 'adicionais']);
    expect(tips[0].title).toBe('5 produtos sem foto');
    expect(tips[0].text).toContain('A, B, C e mais 2');
    expect(tips.find(t => t.id === 'combo')?.href).toBe('/dashboard/cardapio/combo/novo');
  });
});
