import { MONTHLY_PLANS, TRIAL_DAYS } from '../monthly-pricing';
import { formatCents } from '../money';

/**
 * Conferência feita por código, sem IA: pega promessa e preço errado mesmo se os dois modelos deixarem passar.
 * Devolve frases prontas para a tela. Vazio = nada encontrado (não é garantia de que está certo).
 */
export function factProblems(text: string, allowedHosts: string[] = []): string[] {
  const out: string[] = [];
  const t = text.normalize('NFC').replace(/\u00a0/g, ' ');
  const official = new Set<number>(MONTHLY_PLANS.map(p => p.cents));

  // Valor em reais perto de palavra de assinatura precisa ser um preço oficial.
  for (const m of t.matchAll(/R\$\s?(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d{2}))?/g)) {
    const cents = Number(m[1].replace(/\./g, '')) * 100 + Number(m[2] ?? 0);
    const around = t.slice(Math.max(0, m.index - 60), m.index + m[0].length + 40);
    if (/plano|mensal|assinatura|por m[êe]s|\/\s?m[êe]s|essencial|\bpro\b|premium/i.test(around) && cents > 0 && !official.has(cents)) {
      out.push(`Preço ${m[0]} não é de nenhum plano oficial (${MONTHLY_PLANS.map(p => `${p.short} ${formatCents(p.cents)}`).join(', ')}).`);
    }
  }
  for (const m of t.matchAll(/(\d+)\s*dias?\s+(?:de teste\s+)?gr[áa]tis/gi)) {
    if (Number(m[1]) !== TRIAL_DAYS) out.push(`O teste grátis é de ${TRIAL_DAYS} dias, e o texto diz ${m[1]}.`);
  }
  const rules: [RegExp, string][] = [
    [/sem\s+(?:precisar\s+)?(?:criar|fazer|ter)\s+(?:uma\s+)?conta|sem\s+(?:fazer\s+)?cadastro/i, 'O cliente precisa de conta para pedir pelo cardápio: não diga "sem cadastro".'],
    [/\bgarant(?:ido|ida|imos|ia de|e que)\b|resultado certo/i, 'Promessa de garantia ou resultado.'],
    [/\b(?:aument|cresc|economiz|reduz|dobr|tripl)\w*[^.!?\n]{0,40}\d+\s?%|\d+\s?%\s+(?:a mais|mais|menos|de economia|de aumento)/i, 'Percentual de ganho ou economia sem comprovação.'],
    [/nossos clientes (?:dizem|contam|relatam)|depoimento|já s[ãa]o (?:mais de )?\d+ (?:lojas|restaurantes|clientes)/i, 'Depoimento ou número de clientes: só com prova e autorização.'],
    [/\bmelhor (?:card[áa]pio|plataforma|sistema) do (?:brasil|mercado|mundo)\b/i, 'Superlativo que não dá para provar.'],
    [/\bdesconto de\b|\bcupom de\b[^.\n]{0,30}\bassinatura\b/i, 'Desconto precisa da sua autorização.'],
  ];
  for (const [re, msg] of rules) if (re.test(t)) out.push(msg);

  for (const m of t.matchAll(/https?:\/\/([^\s/?#)\]]+)/gi)) {
    const host = m[1].toLowerCase();
    if (!allowedHosts.includes(host)) out.push(`Link para outro site: ${host}.`);
  }
  return [...new Set(out)];
}
