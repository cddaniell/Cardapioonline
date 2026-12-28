import { localDate } from './hours';

/**
 * Planos NextMenu (mensalidade fixa, sem taxa por pedido). Valores em centavos de BRL.
 * Todos os planos têm todos os recursos: o que muda é a quantidade de pedidos online concluídos
 * no mês e o limite diário de respostas da IA do WhatsApp (só no Essencial; Pro e Premium sem limite). A loja nunca é bloqueada por passar do
 * limite: a fatura do mês sai pelo plano da quantidade de pedidos que ela teve.
 */
export const MONTHLY_PLANS = [
  { code: 'essencial', short: 'Essencial', name: 'NextMenu Essencial', cents: 7_999, maxOrders: 300, aiDaily: 100 },
  { code: 'profissional', short: 'Pro', name: 'NextMenu Pro', cents: 14_999, maxOrders: 470, aiDaily: null },
  { code: 'rede', short: 'Premium', name: 'NextMenu Premium', cents: 22_999, maxOrders: null, aiDaily: null },
] as const;

export type MonthlyPlan = (typeof MONTHLY_PLANS)[number];
export type PlanCode = MonthlyPlan['code'];

/** Dias de teste grátis, contados a partir da assinatura. */
export const TRIAL_DAYS = 14;
/** A partir de quanto do limite a loja recebe o aviso de que está perto de mudar de plano. */
export const NEAR_LIMIT = 0.8;
/** Limite de IA durante o teste grátis e na cortesia (tudo liberado, como no Premium). */
export const TRIAL_AI_DAILY = null;
/** null = sem limite diário de respostas da IA. */
export type AiDaily = number | null;
/** "até 100 respostas por dia" ou "respostas sem limite". */
export const aiDailyLabel = (aiDaily: AiDaily) => aiDaily === null ? 'respostas sem limite' : `até ${aiDaily} respostas por dia`;

export function monthlyPlan(code: string | null | undefined) {
  return MONTHLY_PLANS.find(plan => plan.code === code) ?? null;
}

export const isPlanCode = (code: unknown): code is PlanCode => typeof code === 'string' && !!monthlyPlan(code);

/** Plano pela quantidade de pedidos do mês (o primeiro cujo limite comporta). */
export function planForOrders(orders: number): MonthlyPlan {
  return MONTHLY_PLANS.find(plan => plan.maxOrders === null || orders <= plan.maxOrders) ?? MONTHLY_PLANS[MONTHLY_PLANS.length - 1];
}

/** O maior entre dois planos (usado para não baixar o limite da IA no meio do mês). */
export function higherPlan(a: MonthlyPlan, b: MonthlyPlan): MonthlyPlan {
  return MONTHLY_PLANS.indexOf(a) >= MONTHLY_PLANS.indexOf(b) ? a : b;
}

export function nextPlan(plan: MonthlyPlan): MonthlyPlan | null {
  return MONTHLY_PLANS[MONTHLY_PLANS.indexOf(plan) + 1] ?? null;
}

/** "até 300 pedidos por mês" / "de 301 a 470 pedidos por mês" / "acima de 470 pedidos por mês, sem limite". */
export function planRange(plan: MonthlyPlan): string {
  const i = MONTHLY_PLANS.indexOf(plan);
  const prev = i > 0 ? MONTHLY_PLANS[i - 1].maxOrders : null;
  if (plan.maxOrders === null) return `acima de ${prev} pedidos por mês, sem limite`;
  return prev === null ? `até ${plan.maxOrders} pedidos por mês` : `de ${prev + 1} a ${plan.maxOrders} pedidos por mês`;
}

export type UsageLevel = 'ok' | 'perto' | 'passou';

/** Situação dos pedidos do mês em relação ao plano em que a loja está. */
export function usageLevel(orders: number, plan: MonthlyPlan): UsageLevel {
  if (plan.maxOrders === null) return 'ok';
  if (orders > plan.maxOrders) return 'passou';
  return orders >= Math.ceil(plan.maxOrders * NEAR_LIMIT) ? 'perto' : 'ok';
}

/** Valor proporcional aos dias cobrados do mês (arredondado ao centavo). */
export function proratedCents(cents: number, billableDays: number, daysInMonth: number): number {
  if (billableDays <= 0) return 0;
  if (billableDays >= daysInMonth) return cents;
  return Math.round((cents * billableDays) / daysInMonth);
}

/** Dias do mês "AAAA-MM-01". */
export function daysInMonth(month: string): number {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Diferença em dias entre duas datas "AAAA-MM-DD" (fim exclusivo). */
export function daysBetween(start: string, endExclusive: string): number {
  return Math.round((Date.parse(`${endExclusive}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000);
}

export type SubscriptionPhase = 'assinar' | 'teste' | 'ativa' | 'inadimplente' | 'cortesia';

export interface SubscriptionState { status: string; subscribedAt: Date | null; trialEndsAt: Date | null }

/**
 * Fase da assinatura, para telas e regras:
 * - assinar: ainda não assinou (ou cancelou). O painel pede a assinatura antes de tudo.
 * - teste: assinou e está nos 14 dias grátis.
 * - ativa: depois do teste, com mensalidade.
 */
export function subscriptionPhase(s: SubscriptionState | null, now = new Date()): SubscriptionPhase {
  if (!s || s.status === 'cancelada') return 'assinar';
  if (s.status === 'cortesia') return 'cortesia';
  if (!s.subscribedAt) return 'assinar';
  if (s.status === 'inadimplente') return 'inadimplente';
  if (s.trialEndsAt && s.trialEndsAt.getTime() > now.getTime()) return 'teste';
  return 'ativa';
}

/** Dias que faltam do teste (arredonda para cima; 0 quando acabou). */
export function trialDaysLeft(trialEndsAt: Date | null, now = new Date()): number {
  if (!trialEndsAt) return 0;
  return Math.max(0, Math.ceil((trialEndsAt.getTime() - now.getTime()) / 86_400_000));
}

/** Data "DD/MM/AAAA" no fuso de São Paulo. */
export function formatDateBr(d: Date): string {
  return localDate(d, 'America/Sao_Paulo').split('-').reverse().join('/');
}

/** Situação da assinatura em poucas palavras (listas do admin). */
export function subscriptionLabel(s: { sub_status: string | null; subscribed_at: Date | null; trial_ends_at: Date | null; plan_code: string | null }, now = new Date()): string {
  if (!s.sub_status) return 'Sem assinatura';
  const phase = subscriptionPhase({ status: s.sub_status, subscribedAt: s.subscribed_at, trialEndsAt: s.trial_ends_at }, now);
  const plan = monthlyPlan(s.plan_code)?.short ?? '';
  if (phase === 'assinar') return 'Aguardando assinatura';
  if (phase === 'cortesia') return 'Cortesia (isento)';
  if (phase === 'teste') return `Teste grátis até ${formatDateBr(s.trial_ends_at!)}${plan ? ` · ${plan}` : ''}`;
  if (phase === 'inadimplente') return `Em atraso${plan ? ` · ${plan}` : ''}`;
  return plan ? `Mensalidade · ${plan}` : 'Mensalidade';
}
