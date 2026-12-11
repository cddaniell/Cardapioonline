import { describe, expect, it } from 'vitest';
import { decide, hoursText, intentOf, phonesFromWaId, type BotStore } from '@/lib/whatsapp-bot';

const store: BotStore = {
  name: 'Lanchonete do Zé', greeting: '', menuUrl: 'https://x.test/loja/ze',
  status: { kind: 'aberta', title: 'Aberta agora', detail: 'Fecha às 23:00' },
  weekly: [0, 1, 2, 3, 4, 5, 6].map(weekday => ({ weekday, opens: '18:00', closes: '23:00' })), address: 'Rua A, 10, Centro',
};
const now = new Date('2026-12-11T20:00:00Z');
const fresh = { humanUntil: null, lastMenuAt: null };

describe('robô do WhatsApp', () => {
  it('entende o que o cliente quer', () => {
    expect(intentOf('oi')).toBe('menu');
    expect(intentOf('Boa noite!')).toBe('menu');
    expect(intentOf('cardapio')).toBe('cardapio');
    expect(intentOf('Quero fazer um pedido')).toBe('cardapio');
    expect(intentOf('1')).toBe('cardapio');
    expect(intentOf('cadê meu pedido?')).toBe('pedido');
    expect(intentOf('2')).toBe('pedido');
    expect(intentOf('quero falar com atendente')).toBe('atendente');
    expect(intentOf('Que horas abre?')).toBe('info');
    expect(intentOf('onde fica o endereço')).toBe('info');
    expect(intentOf('MENU')).toBe('voltar');
    expect(intentOf('atendente')).toBe('atendente');
  });

  it('converte o número do WhatsApp para o telefone dos pedidos', () => {
    expect(phonesFromWaId('5511977776666')).toEqual(['11977776666']);
    expect(phonesFromWaId('551177776666')).toEqual(['1177776666', '11977776666']);
    expect(phonesFromWaId('551133334444')).toEqual(['1133334444']);
    expect(phonesFromWaId('14155550000')).toEqual([]);
  });

  it('primeira mensagem: saudação com a situação da loja e botões', () => {
    const d = decide('oi', fresh, store, null, now);
    expect(d.showedMenu).toBe(true);
    expect(d.replies).toHaveLength(1);
    expect(d.replies[0].kind).toBe('buttons');
    expect(d.replies[0].body).toContain('Lanchonete do Zé');
    expect(d.replies[0].body).toContain('Estamos abertos. Fecha às 23:00');
    const again = decide('blá', { humanUntil: null, lastMenuAt: new Date(now.getTime() - 60_000) }, store, null, now);
    expect(again.replies[0].body).toMatch(/^Não entendi/);
    expect(decide('oi', fresh, { ...store, greeting: 'Bem-vindo à casa!' }, null, now).replies[0].body).toMatch(/^Bem-vindo à casa!/);
  });

  it('cardápio, pedido, horários e loja fechada', () => {
    expect(decide('cardapio', fresh, store, null, now).replies[0].body).toContain('https://x.test/loja/ze');
    const closed = { ...store, status: { kind: 'fechada' as const, title: 'Fechada agora', detail: 'Abre hoje às 18:00' } };
    expect(decide('cardapio', fresh, closed, null, now).replies[0].body).toContain('Fechada agora. Abre hoje às 18:00.');
    expect(decide('pedido', fresh, store, null, now).replies[0].body).toMatch(/Não encontrei pedido/);
    const order = { number: 42, statusLabel: 'Em preparo', trackUrl: 'https://x.test/pedido/abc', final: false };
    const p = decide('pedido', fresh, store, order, now).replies[0].body;
    expect(p).toContain('*#42* — Em preparo');
    expect(p).toContain('https://x.test/pedido/abc');
    const info = decide('horário', fresh, store, null, now).replies[0].body;
    expect(info).toContain('Todos os dias: 18:00 às 23:00');
    expect(info).toContain('📍 Rua A, 10, Centro');
  });

  it('atendente: robô fica quieto até o cliente mandar "menu"', () => {
    const a = decide('atendente', fresh, store, null, now);
    expect(a.humanUntil!.getTime()).toBe(now.getTime() + 120 * 60_000);
    const quiet = decide('oi?', { humanUntil: a.humanUntil!, lastMenuAt: null }, store, null, now);
    expect(quiet.replies).toEqual([]);
    const back = decide('menu', { humanUntil: a.humanUntil!, lastMenuAt: null }, store, null, now);
    expect(back.humanUntil).toBeNull();
    expect(back.replies[0].kind).toBe('buttons');
    // passou o tempo: volta a responder sozinho
    expect(decide('oi', { humanUntil: new Date(now.getTime() - 1000), lastMenuAt: null }, store, null, now).replies).toHaveLength(1);
  });

  it('horários por dia quando mudam', () => {
    expect(hoursText([{ weekday: 1, opens: '11:00', closes: '14:00' }, { weekday: 1, opens: '18:00', closes: '23:00' }]))
      .toContain('Segunda: 11:00 às 14:00 e 18:00 às 23:00');
    expect(hoursText([])).toBe('Todos os dias: Fechado');
  });
});
