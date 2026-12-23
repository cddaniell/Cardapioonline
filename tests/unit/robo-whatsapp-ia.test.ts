import { describe, expect, it } from 'vitest';
import { finalText, storeBrief, customerBrief, systemPrompt, toTurns, type AiStore } from '@/lib/whatsapp-ai';

const store: AiStore = {
  name: 'Lanche Bom', greeting: '', menuUrl: 'https://site.test/loja/lanche-bom',
  status: { kind: 'aberta', title: 'Aberta agora', detail: 'Fecha às 23:00' },
  weekly: [0, 1, 2, 3, 4, 5, 6].map(weekday => ({ weekday, opens: '18:00', closes: '23:00' })),
  address: 'Rua A, 10 - Centro', description: 'Hambúrguer artesanal',
  delivery: true, pickup: true, pickupEta: 20, payments: { cash: true, card: false, pix: true },
  deliveryMode: 'bairros', areas: [{ name: 'Centro', feeCents: 500, minOrderCents: 2000, etaMinutes: 40 }],
  categories: [{ name: 'Lanches', products: [
    { name: 'X-Burguer', description: 'Pão, carne e queijo', priceCents: 1890, available: true, sizes: [] },
    { name: 'X-Bacon', description: '', priceCents: 2290, available: false, sizes: [] },
  ] }, { name: 'Pizzas', products: [
    { name: 'Calabresa', description: '', priceCents: 0, available: true, sizes: [{ name: 'Média', priceCents: 4000 }, { name: 'Grande', priceCents: 5200 }] },
  ] }],
};

describe('resumo da loja para a IA', () => {
  it('leva cardápio, preços, entrega, pagamento, horário e o link', () => {
    const b = storeBrief(store).replace(/\u00a0/g, ' ');
    expect(b).toContain('Loja: Lanche Bom');
    expect(b).toContain('Aberta agora. Fecha às 23:00.');
    expect(b).toContain('Todos os dias: 18:00 às 23:00');
    expect(b).toContain('- X-Burguer: R$ 18,90 — Pão, carne e queijo');
    expect(b).toContain('- X-Bacon: R$ 22,90 (esgotado hoje)');
    expect(b).toContain('Média R$ 40,00 / Grande R$ 52,00');
    expect(b).toContain('- Centro: taxa R$ 5,00, pedido mínimo R$ 20,00, cerca de 40 min');
    expect(b).toContain('Pagamento: Pix, dinheiro.');
    expect(b).toContain('Link do cardápio para fazer o pedido: https://site.test/loja/lanche-bom');
    expect(customerBrief(null)).toContain('ainda não tem pedido');
  });

  it('inclui o último pedido do cliente quando existe', () => {
    const b = customerBrief({ number: 42, statusLabel: 'Saiu para entrega', trackUrl: 'https://site.test/pedido/abc', final: false });
    expect(b).toContain('#42, situação "Saiu para entrega"');
    expect(b).toContain('https://site.test/pedido/abc');
  });

  it('o resumo da loja é o mesmo para clientes diferentes (fica em cache)', () => {
    expect(storeBrief(store)).not.toMatch(/cliente ainda não tem pedido|Último pedido/);
  });

  it('as instruções proíbem inventar preço e anotar pedido pela conversa', () => {
    const p = systemPrompt();
    expect(p).toMatch(/Nunca invente preço/);
    expect(p).toMatch(/não anota pedidos pela conversa/);
  });
});

describe('conversa enviada para a IA', () => {
  it('junta mensagens seguidas, troca id de botão pelo texto e começa e termina no cliente', () => {
    expect(toTurns([
      { direction: 'enviada', body: 'Olá! menu' },
      { direction: 'recebida', body: 'oi' },
      { direction: 'recebida', body: 'cardapio' },
      { direction: 'enviada', body: 'Faça seu pedido' },
      { direction: 'recebida', body: 'quanto custa?' },
    ])).toEqual([
      { role: 'user', content: 'oi\nVer cardápio' },
      { role: 'assistant', content: 'Faça seu pedido' },
      { role: 'user', content: 'quanto custa?' },
    ]);
    expect(toTurns([{ direction: 'recebida', body: 'oi' }, { direction: 'enviada', body: 'resposta' }])).toEqual([{ role: 'user', content: 'oi' }]);
  });
});

describe('resposta final da IA', () => {
  const menu = 'https://site.test/loja/lanche-bom';
  it('ação cardápio sempre leva o link da loja', () => {
    expect(finalText({ resposta: 'Pode pedir pelo link!', acao: 'cardapio' }, menu, null)).toBe(`Pode pedir pelo link!\n\n👉 ${menu}`);
    expect(finalText({ resposta: `Peça aqui: ${menu}`, acao: 'cardapio' }, menu, null)).toBe(`Peça aqui: ${menu}`);
  });
  it('tira links de outros sites e mantém o da loja e o do pedido', () => {
    const t = finalText({ resposta: `Veja https://outro.example/x e ${menu} e https://site.test/pedido/abc`, acao: 'responder' }, menu, 'https://site.test/pedido/abc');
    expect(t).not.toContain('outro.example');
    expect(t).toContain(menu);
    expect(t).toContain('https://site.test/pedido/abc');
  });
  it('ação atendente explica como voltar ao robô e o texto tem limite', () => {
    expect(finalText({ resposta: 'Chamei a equipe.', acao: 'atendente' }, menu, null)).toContain('mande *menu*');
    expect(finalText({ resposta: 'a'.repeat(5000), acao: 'responder' }, menu, null).length).toBe(700);
  });
});

describe('personalidade da IA e passo a passo', () => {
  it('nome do atendente e jeito de falar entram no resumo, sem caracteres estranhos', async () => {
    const { personaLines } = await import('@/lib/whatsapp-ai');
    const t = personaLines('Ana <script>', 'descontraido');
    expect(t).toContain('Seu nome de atendente virtual: Ana script.');
    expect(t).toMatch(/descontraído/);
    expect(personaLines('', 'formal')).not.toContain('Seu nome');
    expect(personaLines('', 'formal')).toMatch(/formal/);
  });
  it('a primeira etapa não feita é a atual; bloqueadas são puladas', async () => {
    const { stepStates } = await import('@/lib/whatsapp-guide');
    expect(stepStates([true, false, false])).toEqual(['feito', 'agora', 'depois']);
    expect(stepStates([true, false, false], [false, true, false])).toEqual(['feito', 'bloqueado', 'agora']);
    expect(stepStates([true, true])).toEqual(['feito', 'feito']);
  });
});
