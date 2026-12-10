import { describe, expect, it } from 'vitest';
import { describeNextOpen, storeState, zonedToUtc, type WeeklyShift } from '@/lib/hours';

const SP = 'America/Sao_Paulo';
// 2026-12-11 é sexta-feira (weekday 5). São Paulo = UTC−3 (sem horário de verão).
const at = (iso: string) => new Date(iso);
const all = (opens: string, closes: string): WeeklyShift[] => [0, 1, 2, 3, 4, 5, 6].map(weekday => ({ weekday, opens, closes }));
const noPause = { paused: false, until: null };

describe('horário de funcionamento', () => {
  it('converte horário local em UTC', () => {
    expect(zonedToUtc(2026, 12, 11, 18 * 60, SP).toISOString()).toBe('2026-12-11T21:00:00.000Z');
    expect(zonedToUtc(2026, 12, 11, 18 * 60, 'America/Manaus').toISOString()).toBe('2026-12-11T22:00:00.000Z');
    expect(zonedToUtc(2026, 12, 11, 18 * 60, 'America/Rio_Branco').toISOString()).toBe('2026-12-11T23:00:00.000Z');
  });

  it('abre e fecha no horário, com dois turnos no dia', () => {
    const w = [{ weekday: 5, opens: '11:00', closes: '14:00' }, { weekday: 5, opens: '18:00', closes: '23:00' }];
    expect(storeState(at('2026-12-11T13:59:00-03:00'), SP, w, [], noPause).state).toBe('aberta');
    const between = storeState(at('2026-12-11T15:00:00-03:00'), SP, w, [], noPause);
    expect(between.state).toBe('fechada');
    expect(between.state === 'fechada' && between.nextOpen?.toISOString()).toBe('2026-12-11T21:00:00.000Z');
    expect(storeState(at('2026-12-11T18:00:00-03:00'), SP, w, [], noPause).state).toBe('aberta');
    expect(storeState(at('2026-12-11T23:00:00-03:00'), SP, w, [], noPause).state).toBe('fechada');
  });

  it('turno que passa da meia-noite continua aberto na madrugada do dia seguinte', () => {
    const w = [{ weekday: 5, opens: '18:00', closes: '02:00' }];                     // só sexta
    const sat1am = storeState(at('2026-12-12T01:30:00-03:00'), SP, w, [], noPause);  // sábado 01:30
    expect(sat1am.state).toBe('aberta');
    expect(sat1am.state === 'aberta' && sat1am.closesAt.toISOString()).toBe('2026-12-12T05:00:00.000Z');
    expect(storeState(at('2026-12-12T02:00:00-03:00'), SP, w, [], noPause).state).toBe('fechada');
    expect(storeState(at('2026-12-11T17:59:00-03:00'), SP, w, [], noPause).state).toBe('fechada');
  });

  it('cada loja usa o próprio fuso', () => {
    const w = all('18:00', '23:00');
    const now = at('2026-12-11T21:30:00Z');   // 18:30 em SP, 17:30 em Manaus
    expect(storeState(now, SP, w, [], noPause).state).toBe('aberta');
    expect(storeState(now, 'America/Manaus', w, [], noPause).state).toBe('fechada');
  });

  it('data especial fecha o dia ou troca o horário', () => {
    const w = all('11:00', '22:00');
    const xmas = [{ date: '2026-12-25', closed: true }];
    expect(storeState(at('2026-12-25T12:00:00-03:00'), SP, w, xmas, noPause).state).toBe('fechada');
    const special = [{ date: '2026-12-24', closed: false, opens: '10:00', closes: '15:00' }];
    expect(storeState(at('2026-12-24T16:00:00-03:00'), SP, w, special, noPause).state).toBe('fechada');
    expect(storeState(at('2026-12-24T10:30:00-03:00'), SP, w, special, noPause).state).toBe('aberta');
  });

  it('pausa tem prioridade e volta sozinha', () => {
    const w = all('00:00', '00:00');   // 24 horas
    const now = at('2026-12-11T20:00:00-03:00');
    expect(storeState(now, SP, w, [], { paused: true, until: null }).state).toBe('pausada');
    expect(storeState(now, SP, w, [], { paused: true, until: at('2026-12-11T20:30:00-03:00') }).state).toBe('pausada');
    expect(storeState(now, SP, w, [], { paused: true, until: at('2026-12-11T19:30:00-03:00') }).state).toBe('aberta');
  });

  it('sem horário cadastrado fica fechada', () => {
    const s = storeState(at('2026-12-11T20:00:00-03:00'), SP, [], [], noPause);
    expect(s).toEqual({ state: 'fechada', nextOpen: null });
  });

  it('texto do próximo horário', () => {
    const now = at('2026-12-11T15:00:00-03:00');   // sexta
    expect(describeNextOpen(now, at('2026-12-11T18:00:00-03:00'), SP)).toBe('Abre hoje às 18:00');
    expect(describeNextOpen(now, at('2026-12-12T11:00:00-03:00'), SP)).toBe('Abre amanhã às 11:00');
    expect(describeNextOpen(now, at('2026-12-15T11:00:00-03:00'), SP)).toBe('Abre terça às 11:00');
  });
});
