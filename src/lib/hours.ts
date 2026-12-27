/**
 * Horário de funcionamento: decide se a loja está aberta agora, no fuso da própria loja.
 * - Vários turnos no mesmo dia (ex.: 11:00–14:00 e 18:00–23:00).
 * - Turno que passa da meia-noite (ex.: 18:00–02:00): fecha no dia seguinte.
 * - Datas especiais substituem o dia da semana (fechado, ou horário próprio).
 * - Pausa manual de pedidos tem prioridade.
 * Funções puras (sem banco), usadas no servidor e testadas em tests/unit.
 */
export interface WeeklyShift { weekday: number; opens: string; closes: string }          // 0 = domingo; "HH:MM"
export interface SpecialDay { date: string; closed: boolean; opens?: string | null; closes?: string | null } // "YYYY-MM-DD"
export interface Interval { start: Date; end: Date }

export const WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'] as const;
export const TIMEZONES = [
  ['America/Sao_Paulo', 'Brasília (SP, RJ, MG, Sul, Nordeste, GO, DF)'],
  ['America/Manaus', 'Amazonas, RR, RO, MT, MS (−1h)'],
  ['America/Cuiaba', 'Mato Grosso (−1h)'],
  ['America/Campo_Grande', 'Mato Grosso do Sul (−1h)'],
  ['America/Porto_Velho', 'Rondônia (−1h)'],
  ['America/Boa_Vista', 'Roraima (−1h)'],
  ['America/Rio_Branco', 'Acre (−2h)'],
  ['America/Noronha', 'Fernando de Noronha (+1h)'],
  ['America/Belem', 'Pará e Amapá'],
  ['America/Fortaleza', 'CE, RN, PB, PI, MA'],
  ['America/Recife', 'Pernambuco'],
  ['America/Maceio', 'Alagoas e Sergipe'],
  ['America/Bahia', 'Bahia'],
  ['America/Araguaina', 'Tocantins'],
  ['America/Eirunepe', 'Oeste do Amazonas, horário do Acre (−2h)'],
] as const;
export const isTimezone = (tz: string) => TIMEZONES.some(([z]) => z === tz);
export const timezoneLabel = (tz: string) => TIMEZONES.find(([z]) => z === tz)?.[1] ?? tz;

/** Estados do Brasil (sigla, nome), em ordem alfabética do nome. */
export const UFS = [
  ['AC', 'Acre'], ['AL', 'Alagoas'], ['AP', 'Amapá'], ['AM', 'Amazonas'], ['BA', 'Bahia'], ['CE', 'Ceará'], ['DF', 'Distrito Federal'],
  ['ES', 'Espírito Santo'], ['GO', 'Goiás'], ['MA', 'Maranhão'], ['MT', 'Mato Grosso'], ['MS', 'Mato Grosso do Sul'], ['MG', 'Minas Gerais'],
  ['PA', 'Pará'], ['PB', 'Paraíba'], ['PR', 'Paraná'], ['PE', 'Pernambuco'], ['PI', 'Piauí'], ['RJ', 'Rio de Janeiro'], ['RN', 'Rio Grande do Norte'],
  ['RS', 'Rio Grande do Sul'], ['RO', 'Rondônia'], ['RR', 'Roraima'], ['SC', 'Santa Catarina'], ['SP', 'São Paulo'], ['SE', 'Sergipe'], ['TO', 'Tocantins'],
] as const;
export const isUf = (uf: string) => UFS.some(([u]) => u === uf);

const semAcento = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
/** Municípios do oeste do Amazonas que seguem o horário do Acre (Lei 12.876/2013). */
const AM_OESTE = new Set(['atalaia do norte', 'benjamin constant', 'boca do acre', 'eirunepe', 'envira', 'guajara', 'ipixuna', 'itamarati', 'pauini', 'sao paulo de olivenca', 'tabatinga', 'amatura', 'santo antonio do ica']);
const POR_UF: Record<string, string> = {
  AC: 'America/Rio_Branco', AM: 'America/Manaus', RR: 'America/Boa_Vista', RO: 'America/Porto_Velho', MT: 'America/Cuiaba', MS: 'America/Campo_Grande',
  PA: 'America/Belem', AP: 'America/Belem', CE: 'America/Fortaleza', RN: 'America/Fortaleza', PB: 'America/Fortaleza', PI: 'America/Fortaleza', MA: 'America/Fortaleza',
  PE: 'America/Recife', AL: 'America/Maceio', SE: 'America/Maceio', BA: 'America/Bahia', TO: 'America/Araguaina',
};
/** Fuso da loja a partir do estado e da cidade. Estados fora da lista seguem o horário de Brasília. */
export function timezoneFor(uf: string, city = ''): string {
  const c = semAcento(city);
  if (uf === 'PE' && c.includes('noronha')) return 'America/Noronha';
  if (uf === 'AM' && AM_OESTE.has(c)) return 'America/Eirunepe';
  return POR_UF[uf] ?? 'America/Sao_Paulo';
}

const toMin = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };

/** Partes da data/hora local num fuso. */
function localParts(d: Date, tz: string) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', weekday: 'short' });
  const p = Object.fromEntries(f.formatToParts(d).map(x => [x.type, x.value]));
  return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour, mi: +p.minute, s: +p.second, date: `${p.year}-${p.month}-${p.day}` };
}

/** Converte data/hora local do fuso em instante UTC (corrige horário de verão, se houver). */
export function zonedToUtc(y: number, mo: number, d: number, minutes: number, tz: string): Date {
  const guess = Date.UTC(y, mo - 1, d, 0, minutes);
  const offset = (t: number) => { const p = localParts(new Date(t), tz); return Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s) - t; };
  let t = guess - offset(guess);
  t = guess - offset(t);
  return new Date(t);
}

/** Turnos concretos (início e fim em UTC) de alguns dias ao redor de `now`. */
export function intervals(now: Date, tz: string, weekly: WeeklyShift[], specials: SpecialDay[], daysBefore = 1, daysAfter = 8): Interval[] {
  const today = localParts(now, tz);
  const out: Interval[] = [];
  for (let k = -daysBefore; k <= daysAfter; k++) {
    const day = new Date(Date.UTC(today.y, today.mo - 1, today.d + k));
    const y = day.getUTCFullYear(), mo = day.getUTCMonth() + 1, d = day.getUTCDate();
    const date = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const special = specials.find(s => s.date === date);
    const shifts = special
      ? (special.closed || !special.opens || !special.closes ? [] : [{ opens: special.opens, closes: special.closes }])
      : weekly.filter(w => w.weekday === day.getUTCDay());
    for (const s of shifts) {
      const o = toMin(s.opens), c = toMin(s.closes);
      const start = zonedToUtc(y, mo, d, o, tz);
      const end = zonedToUtc(y, mo, d, c <= o ? c + 24 * 60 : c, tz);   // passa da meia-noite
      out.push({ start, end });
    }
  }
  return out.sort((a, b) => a.start.getTime() - b.start.getTime());
}

export type StoreState =
  | { state: 'aberta'; closesAt: Date }
  | { state: 'fechada'; nextOpen: Date | null }
  | { state: 'pausada'; until: Date | null; nextOpen: Date | null };

export function storeState(now: Date, tz: string, weekly: WeeklyShift[], specials: SpecialDay[], pause: { paused: boolean; until: Date | null }): StoreState {
  const list = intervals(now, tz, weekly, specials);
  const open = list.filter(i => i.start <= now && now < i.end).sort((a, b) => b.end.getTime() - a.end.getTime())[0];
  // Turnos colados (ex.: 18:00–00:00 e 00:00–02:00, ou 24 horas todo dia) contam como um só.
  let closesAt = open?.end;
  if (closesAt) for (const i of list) if (i.start <= closesAt && i.end > closesAt) closesAt = i.end;
  const nextOpen = list.find(i => i.start > now && !(closesAt && i.start <= closesAt))?.start ?? null;
  const paused = pause.paused && (!pause.until || pause.until > now);
  if (paused) return { state: 'pausada', until: pause.until, nextOpen: open ? null : nextOpen };
  if (open) return { state: 'aberta', closesAt: closesAt! };
  return { state: 'fechada', nextOpen };
}

/** Texto curto para o cliente: "Abre hoje às 18:00", "Abre amanhã às 11:00", "Abre sexta às 11:00". */
export function describeNextOpen(now: Date, next: Date | null, tz: string): string {
  if (!next) return 'Sem horário de abertura cadastrado';
  const a = localParts(now, tz), b = localParts(next, tz);
  const hm = `${String(b.h).padStart(2, '0')}:${String(b.mi).padStart(2, '0')}`;
  const diff = Math.round((Date.UTC(b.y, b.mo - 1, b.d) - Date.UTC(a.y, a.mo - 1, a.d)) / 86400000);
  if (diff === 0) return `Abre hoje às ${hm}`;
  if (diff === 1) return `Abre amanhã às ${hm}`;
  if (diff < 7) return `Abre ${WEEKDAYS[new Date(Date.UTC(b.y, b.mo - 1, b.d)).getUTCDay()].toLowerCase()} às ${hm}`;
  return `Abre em ${String(b.d).padStart(2, '0')}/${String(b.mo).padStart(2, '0')} às ${hm}`;
}

export const formatTime = (d: Date, tz: string) => { const p = localParts(d, tz); return `${String(p.h).padStart(2, '0')}:${String(p.mi).padStart(2, '0')}`; };
export const localDate = (d: Date, tz: string) => localParts(d, tz).date;

/**
 * Confere a grade da semana: horário válido, até 4 turnos por dia e nenhum turno encavalado
 * (inclusive o da madrugada com o do dia seguinte, e sábado→domingo).
 * Devolve a mensagem do problema, ou null se estiver tudo certo.
 */
export function weeklyProblem(shifts: WeeklyShift[]): string | null {
  const re = /^([01]\d|2[0-3]):[0-5]\d$/;
  const WEEK = 7 * 1440;
  const spans: { a: number; b: number; wd: number }[] = [];
  for (const s of shifts) {
    if (!Number.isInteger(s.weekday) || s.weekday < 0 || s.weekday > 6) return 'Dia da semana inválido.';
    if (!re.test(s.opens) || !re.test(s.closes)) return `${WEEKDAYS[s.weekday]}: horário inválido. Use o formato 18:00.`;
    const o = toMin(s.opens), c = toMin(s.closes);
    const a = s.weekday * 1440 + o, b = s.weekday * 1440 + (c <= o ? c + 1440 : c);
    spans.push({ a, b, wd: s.weekday });
  }
  for (let d = 0; d < 7; d++) if (shifts.filter(s => s.weekday === d).length > 4) return `${WEEKDAYS[d]}: no máximo 4 turnos por dia.`;
  // Compara cada par, considerando a volta da semana (sábado de madrugada invade o domingo).
  for (let i = 0; i < spans.length; i++) for (let j = i + 1; j < spans.length; j++) {
    for (const shift of [-WEEK, 0, WEEK]) {
      const x = spans[i], y = { ...spans[j], a: spans[j].a + shift, b: spans[j].b + shift };
      if (x.a < y.b && y.a < x.b) {
        const [p, q] = [x.wd, spans[j].wd].sort();
        return p === q ? `${WEEKDAYS[p]}: há turnos encavalados.` : `${WEEKDAYS[p]} e ${WEEKDAYS[q]}: um turno da madrugada encosta no outro dia. Ajuste os horários.`;
      }
    }
  }
  return null;
}

/** Frase curta da situação, igual no painel e na vitrine. */
export function stateLabel(s: StoreState, now: Date, tz: string): { title: string; detail: string } {
  if (s.state === 'aberta') {
    const hours = (s.closesAt.getTime() - now.getTime()) / 3_600_000;
    if (hours > 24 * 6) return { title: 'Aberta agora', detail: 'Aberta 24 horas' };
    const sameDay = localDate(s.closesAt, tz) === localDate(now, tz);
    return { title: 'Aberta agora', detail: `Fecha ${sameDay ? '' : hours < 24 ? 'amanhã ' : ''}às ${formatTime(s.closesAt, tz)}`.replace('  ', ' ') };
  }
  if (s.state === 'pausada') return { title: 'Pedidos pausados', detail: s.until ? `Volta às ${formatTime(s.until, tz)}` : 'A loja volta a receber pedidos em breve' };
  return { title: 'Fechada agora', detail: describeNextOpen(now, s.nextOpen, tz) };
}
