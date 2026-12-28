import { WEEKDAYS, type WeeklyShift } from './hours';

/**
 * Regras do robô de WhatsApp (funções puras, testadas em tests/unit/robo-whatsapp.test.ts).
 * O robô não conversa "livre": entende poucas intenções e sempre mostra botões,
 * para funcionar bem com quem tem pouca intimidade com o celular.
 */

export type Intent = 'menu' | 'cardapio' | 'pedido' | 'atendente' | 'info' | 'voltar';
export const BUTTONS = [
  { id: 'cardapio', title: 'Ver cardápio' },
  { id: 'pedido', title: 'Meu pedido' },
  { id: 'atendente', title: 'Falar com atendente' },
] as const;

/** Quanto tempo o robô fica quieto depois que o cliente pede atendente. */
export const HUMAN_MINUTES = 120;
/** Mensagem sem sentido logo depois do menu ganha resposta curta (não repete o menu inteiro). */
export const MENU_REPEAT_MINUTES = 10;

export type Reply = { kind: 'text'; body: string } | { kind: 'buttons'; body: string } | { kind: 'confirm'; body: string };

export interface BotStore {
  name: string; greeting: string; menuUrl: string;
  status: { kind: 'aberta' | 'fechada' | 'pausada'; title: string; detail: string } | null;
  weekly: WeeklyShift[]; address: string | null;
}
export interface BotOrder { number: number; statusLabel: string; trackUrl: string; final: boolean }
export interface BotConversation { humanUntil: Date | null; lastMenuAt: Date | null }

const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Intenção da mensagem: id do botão tocado ou texto digitado. */
export function intentOf(input: string): Intent {
  const raw = input.trim();
  if ((BUTTONS as readonly { id: string }[]).some(b => b.id === raw)) return raw as Intent;
  const t = plain(raw);
  if (/^(menu|inicio|voltar|robo|oi robo)$/.test(t)) return 'voltar';
  if (/^1$/.test(t) || /\b(cardapio|fazer (um )?pedido|quero pedir|pedir|precos?|valores?|promocao|promocoes)\b/.test(t)) return 'cardapio';
  if (/^2$/.test(t) || /\b(meu pedido|pedido|status|acompanhar|cade|demora|chegou|chega)\b/.test(t)) return 'pedido';
  if (/^3$/.test(t) || /\b(atendente|atendimento|humano|pessoa|falar com|reclamacao|problema|ajuda)\b/.test(t)) return 'atendente';
  if (/\b(horarios?|abert[ao]|abre|fecha|funciona|endereco|onde fica|localizacao|entrega|entregam|taxa)\b/.test(t)) return 'info';
  return 'menu';
}

/** WhatsApp do Brasil chega como 55 + DDD + número (às vezes sem o 9). Devolve as formas guardadas nos pedidos. */
export function phonesFromWaId(waId: string): string[] {
  const d = waId.replace(/\D/g, '');
  if (!d.startsWith('55')) return [];
  const local = d.slice(2);
  if (local.length === 11) return [local];
  if (local.length === 10) return /^[6-9]/.test(local.slice(2)) ? [local, `${local.slice(0, 2)}9${local.slice(2)}`] : [local];
  return [];
}

const shift = (s: { opens: string; closes: string }) => s.opens === s.closes ? '24 horas' : `${s.opens} às ${s.closes}`;
export function hoursText(weekly: WeeklyShift[]): string {
  const days = WEEKDAYS.map((name, d) => ({ name, text: weekly.filter(s => s.weekday === d).map(shift).join(' e ') || 'Fechado' }));
  if (days.every(x => x.text === days[0].text)) return `Todos os dias: ${days[0].text}`;
  return days.map(x => `${x.name}: ${x.text}`).join('\n');
}

function statusLine(s: BotStore['status']): string {
  if (!s) return '';
  if (s.kind === 'aberta') return `🟢 Estamos abertos. ${s.detail}.`;
  return `🔴 ${s.title}. ${s.detail}.`;
}

export function greetingText(store: BotStore): string {
  const hello = store.greeting.trim() || `Olá! 👋 Aqui é o atendimento automático de *${store.name}*.`;
  return [hello, statusLine(store.status), 'Escolha uma opção:'].filter(Boolean).join('\n\n');
}

/**
 * Decide a resposta. `humanUntil` volta preenchido quando o cliente pede atendente,
 * `null` quando volta ao robô, e `undefined` quando não muda.
 */
export function decide(input: string, conv: BotConversation, store: BotStore, lastOrder: BotOrder | null, now: Date):
  { intent: Intent; replies: Reply[]; humanUntil?: Date | null; showedMenu: boolean } {
  const intent = intentOf(input);
  const inHuman = !!conv.humanUntil && conv.humanUntil > now;
  if (inHuman && intent !== 'voltar') return { intent, replies: [], showedMenu: false };
  const closed = store.status && store.status.kind !== 'aberta';

  switch (intent) {
    case 'cardapio':
      return { intent, showedMenu: false, replies: [{ kind: 'text', body: [
        `Faça seu pedido por aqui 👇\n${store.menuUrl}`,
        'É fácil: escolha os itens, coloque no carrinho e envie. Você acompanha tudo pelo link que aparece no final.',
        closed ? `${statusLine(store.status)} Você já pode olhar o cardápio.` : '',
      ].filter(Boolean).join('\n\n') }] };
    case 'pedido':
      if (!lastOrder) return { intent, showedMenu: true, replies: [{ kind: 'buttons', body: `Não encontrei pedido feito com este número. 🤔\nPara pedir, toque em *Ver cardápio*.` }] };
      return { intent, showedMenu: false, replies: [{ kind: 'text', body:
        `Seu último pedido: *#${lastOrder.number}* — ${lastOrder.statusLabel}.\nAcompanhe por aqui: ${lastOrder.trackUrl}${lastOrder.final ? '' : '\n\nSe precisar, toque em *Falar com atendente*.'}` }] };
    case 'atendente':
      return { intent, showedMenu: false, humanUntil: new Date(now.getTime() + HUMAN_MINUTES * 60_000), replies: [{ kind: 'text', body: [
        'Certo! Avisei a equipe e logo alguém responde por aqui. ⏳',
        closed ? `${statusLine(store.status)} Respondemos assim que possível.` : '',
        'Para voltar ao atendimento automático, mande *menu*.',
      ].filter(Boolean).join('\n\n') }] };
    case 'info':
      return { intent, showedMenu: true, replies: [{ kind: 'buttons', body: [
        `*${store.name}*`, statusLine(store.status), `🕒 Horários\n${hoursText(store.weekly)}`, store.address ? `📍 ${store.address}` : '',
      ].filter(Boolean).join('\n\n') }] };
    case 'voltar':
      return { intent, showedMenu: true, humanUntil: inHuman ? null : undefined, replies: [{ kind: 'buttons', body: greetingText(store) }] };
    default: {
      const recent = conv.lastMenuAt && now.getTime() - conv.lastMenuAt.getTime() < MENU_REPEAT_MINUTES * 60_000;
      return { intent, showedMenu: true, replies: [{ kind: 'buttons', body: recent ? 'Não entendi 🙂 Toque em uma das opções:' : greetingText(store) }] };
    }
  }
}
