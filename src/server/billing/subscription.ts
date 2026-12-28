import 'server-only';
import type { Tx } from '../db';
import { AppError } from '../errors';
import { audit } from '../audit';
import { zonedToUtc } from '@/lib/hours';
import { PLATFORM_TZ, monthOf } from '@/lib/billing';
import { isValidDocument } from '@/lib/cpf';
import {
  higherPlan, isPlanCode, monthlyPlan, planForOrders, subscriptionPhase, TRIAL_AI_DAILY, TRIAL_DAYS, usageLevel,
  type MonthlyPlan, type PlanCode, type SubscriptionPhase, type UsageLevel,
} from '@/lib/monthly-pricing';

export interface Subscription {
  id: string; status: string; planCode: PlanCode | null; subscribedAt: Date | null; trialEndsAt: Date | null;
  canceledAt: Date | null; billingName: string | null; billingDocument: string | null;
}

const toSub = (r: Record<string, unknown>): Subscription => ({
  id: r.id as string, status: r.status as string, planCode: (r.plan_code as PlanCode | null) ?? null,
  subscribedAt: (r.subscribed_at as Date | null) ?? null, trialEndsAt: (r.trial_ends_at as Date | null) ?? null,
  canceledAt: (r.canceled_at as Date | null) ?? null, billingName: (r.billing_name as string | null) ?? null,
  billingDocument: (r.billing_document as string | null) ?? null,
});

/** Assinatura vigente da loja; sem vigente, a última cancelada (para assinar de novo). */
export async function loadSubscription(tx: Tx, tenantId: string): Promise<Subscription | null> {
  const [r] = await tx`
    SELECT id, status, plan_code, subscribed_at, trial_ends_at, canceled_at, billing_name, billing_document
    FROM subscriptions WHERE tenant_id = ${tenantId}
    ORDER BY (status <> 'cancelada') DESC, created_at DESC LIMIT 1`;
  return r ? toSub(r) : null;
}

export const phaseOf = (s: Subscription | null, now = new Date()): SubscriptionPhase => subscriptionPhase(s, now);

/** Início do mês "AAAA-MM-01" no fuso da plataforma, e o início do mês seguinte. */
export function monthBounds(month: string) {
  const [y, m] = month.split('-').map(Number);
  const start = zonedToUtc(y, m, 1, 0, PLATFORM_TZ);
  const end = zonedToUtc(m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1, 1, 0, PLATFORM_TZ);
  const next = `${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, '0')}-01`;
  return { start, end, next };
}

/**
 * Pedidos que contam para o plano: feitos pelo cardápio online (ou link do WhatsApp), concluídos e
 * que não são de teste. Balcão, mesa e cancelados não contam.
 */
export async function countPlanOrders(tx: Tx, tenantId: string, from: Date, to: Date): Promise<number> {
  const [r] = await tx`
    SELECT count(*)::int AS n FROM orders
    WHERE tenant_id = ${tenantId} AND channel = 'online' AND NOT is_test AND status = 'concluido'
      AND created_at >= ${from} AND created_at < ${to}`;
  return r.n as number;
}

export interface MonthUsage { month: string; orders: number; plan: MonthlyPlan; level: UsageLevel; current: MonthlyPlan | null }

/**
 * Uso do mês em andamento: quantos pedidos contam até agora e em que plano a fatura do mês cairia.
 * `current` é o plano da assinatura (o do último mês fechado ou o escolhido ao assinar).
 */
export async function monthUsage(tx: Tx, tenantId: string, sub: Subscription | null, now = new Date()): Promise<MonthUsage> {
  const month = monthOf(now, PLATFORM_TZ);
  const { start, end } = monthBounds(month);
  const orders = await countPlanOrders(tx, tenantId, start, end);
  const current = monthlyPlan(sub?.planCode);
  const byOrders = planForOrders(orders);
  const plan = current ? higherPlan(current, byOrders) : byOrders;
  return { month, orders, plan, level: usageLevel(orders, current ?? byOrders), current };
}

/**
 * Limite diário de respostas da IA do WhatsApp pelo plano. Essencial: 100; Pro, Premium, teste grátis e
 * cortesia: sem limite (Infinity). Cada conversa continua com o teto antiabuso de AI_PER_CONVERSATION_DAILY.
 * `envCap` (WHATSAPP_AI_DAILY_LIMIT definido no servidor) só reduz, nunca aumenta.
 */
export async function aiPlanDailyLimit(tx: Tx, tenantId: string, envCap: number | null, now = new Date()): Promise<number> {
  const sub = await loadSubscription(tx, tenantId);
  const phase = phaseOf(sub, now);
  let limit: number | null;
  // Sem plano ou com a mensalidade atrasada, a IA para (o robô de botões continua respondendo).
  if (phase === 'assinar' || phase === 'inadimplente') return 0;
  if (phase === 'teste' || phase === 'cortesia') limit = TRIAL_AI_DAILY;
  else limit = (await monthUsage(tx, tenantId, sub, now)).plan.aiDaily;
  const plan = limit ?? Number.POSITIVE_INFINITY;
  return envCap === null ? plan : Math.min(plan, envCap);
}

export interface SubscribeInput {
  tenantId: string; userId: string; planCode: string; billingName: string; billingDocument: string;
  acceptedTerms: boolean; ip?: string | null; now?: Date;
}

/**
 * Assinar um plano. O teste grátis de 14 dias começa agora e vale uma vez por loja: quem cancela
 * e assina de novo começa direto na mensalidade (nova linha de assinatura, para a fatura somar
 * os dias de cada período). Escopo de plataforma: a permissão (assinatura.gerenciar) é conferida
 * antes de chamar.
 */
export async function subscribe(tx: Tx, input: SubscribeInput) {
  const now = input.now ?? new Date();
  const name = input.billingName.replace(/\s+/g, ' ').trim();
  const document = input.billingDocument.replace(/\D/g, '');
  if (!isPlanCode(input.planCode)) throw new AppError('invalido', 'Escolha um dos planos.');
  if (name.length < 2 || name.length > 120) throw new AppError('invalido', 'Informe o nome ou a razão social para a cobrança.');
  if (!isValidDocument(document)) throw new AppError('invalido', 'CPF ou CNPJ inválido. Confira os números.');
  if (!input.acceptedTerms) throw new AppError('invalido', 'Para assinar, confirme que entendeu como funciona a cobrança.');

  await tx`SELECT pg_advisory_xact_lock(hashtext(${'assinatura:' + input.tenantId}))`;
  const [current] = await tx`SELECT id, status, subscribed_at FROM subscriptions WHERE tenant_id = ${input.tenantId} AND status <> 'cancelada'`;
  if (current && (current.subscribed_at || current.status === 'cortesia')) throw new AppError('conflito', 'Esta loja já tem uma assinatura ativa.');
  const [used] = await tx`SELECT 1 FROM subscriptions WHERE tenant_id = ${input.tenantId} AND subscribed_at IS NOT NULL LIMIT 1`;
  const firstTime = !used;
  // O teste grátis vale uma vez por CPF/CNPJ: outra loja com o mesmo documento não ganha outro.
  // A tela prometeu "hoje você paga R$ 0,00", então não cobra de surpresa: recusa e manda ao suporte.
  if (firstTime) {
    const [docUsed] = await tx`SELECT 1 FROM subscriptions WHERE billing_document = ${document} AND subscribed_at IS NOT NULL AND tenant_id <> ${input.tenantId} LIMIT 1`;
    if (docUsed) throw new AppError('conflito', 'Este CPF ou CNPJ já usou os 14 dias grátis em outra loja. O teste grátis vale uma vez por CPF ou CNPJ. Fale com o suporte para assinar esta loja.');
  }
  const trialEndsAt = firstTime ? new Date(now.getTime() + TRIAL_DAYS * 86_400_000) : null;
  const status = firstTime ? 'teste' : 'ativa';

  const [row] = current
    ? await tx`
      UPDATE subscriptions SET status = ${status}, plan_code = ${input.planCode}, subscribed_at = ${now}, trial_ends_at = ${trialEndsAt},
        canceled_at = NULL, billing_name = ${name}, billing_document = ${document}, updated_at = now()
      WHERE id = ${current.id} RETURNING id`
    : await tx`
      INSERT INTO subscriptions (tenant_id, plan_id, status, plan_code, subscribed_at, trial_ends_at, billing_name, billing_document)
      SELECT ${input.tenantId}, id, ${status}, ${input.planCode}, ${now}, ${trialEndsAt}, ${name}, ${document} FROM plans WHERE code = 'completo'
      RETURNING id`;
  await audit(tx, {
    tenantId: input.tenantId, actorUserId: input.userId, action: 'assinatura.confirmada', targetType: 'subscription', targetId: row.id,
    metadata: { plano: input.planCode, teste_ate: trialEndsAt?.toISOString() ?? null, primeira_vez: firstTime }, ip: input.ip,
  });
  return { trialEndsAt, firstTime, status };
}

/** Se a loja ainda tem direito aos 14 dias grátis (nunca assinou). */
export async function trialAvailable(tx: Tx, tenantId: string): Promise<boolean> {
  const [used] = await tx`SELECT 1 FROM subscriptions WHERE tenant_id = ${tenantId} AND subscribed_at IS NOT NULL LIMIT 1`;
  return !used;
}

/**
 * Cancelar a assinatura: o cardápio sai do ar na hora e o painel pede nova assinatura.
 * A fatura do mês (se já passou do teste) é proporcional aos dias até o cancelamento.
 */
export async function cancelSubscription(tx: Tx, input: { tenantId: string; userId: string; ip?: string | null; now?: Date }) {
  const now = input.now ?? new Date();
  const sub = await loadSubscription(tx, input.tenantId);
  if (!sub || sub.status === 'cancelada' || !sub.subscribedAt) throw new AppError('conflito', 'Não há assinatura ativa para cancelar.');
  if (sub.status === 'cortesia') throw new AppError('invalido', 'Cortesia é cancelada pelo suporte.');
  await tx`UPDATE subscriptions SET status = 'cancelada', canceled_at = ${now}, updated_at = now() WHERE id = ${sub.id}`;
  await tx`UPDATE stores SET is_published = false WHERE tenant_id = ${input.tenantId} AND is_published`;
  const inTrial = !!sub.trialEndsAt && sub.trialEndsAt > now;
  await audit(tx, {
    tenantId: input.tenantId, actorUserId: input.userId, action: 'assinatura.cancelada', targetType: 'subscription', targetId: sub.id,
    metadata: { plano: sub.planCode, no_teste: inTrial }, ip: input.ip,
  });
  return { inTrial };
}

/**
 * Cortesia (isento da mensalidade), ligada ou desligada pelo superadministrador.
 * Ao desligar, a loja volta para a situação de antes: assinante (teste ou mensalidade) ou, se nunca
 * assinou, o painel pede para escolher o plano.
 */
export async function setCourtesy(tx: Tx, a: { userId: string; ip?: string | null }, tenantId: string, on: boolean, now = new Date()) {
  await tx`SELECT pg_advisory_xact_lock(hashtext(${'assinatura:' + tenantId}))`;
  const [current] = await tx`SELECT id, status, subscribed_at, trial_ends_at FROM subscriptions WHERE tenant_id = ${tenantId} AND status <> 'cancelada'`;
  if (on) {
    if (current?.status === 'cortesia') return;
    if (current) await tx`UPDATE subscriptions SET status = 'cortesia', updated_at = now() WHERE id = ${current.id}`;
    else await tx`INSERT INTO subscriptions (tenant_id, plan_id, status) SELECT ${tenantId}, id, 'cortesia' FROM plans WHERE code = 'completo'`;
  } else {
    if (current?.status !== 'cortesia') throw new AppError('conflito', 'Esta loja não está em cortesia.');
    const back = current.subscribed_at && !(current.trial_ends_at && current.trial_ends_at > now) ? 'ativa' : 'teste';
    await tx`UPDATE subscriptions SET status = ${back}, updated_at = now() WHERE id = ${current.id}`;
  }
  await audit(tx, { tenantId, actorUserId: a.userId, action: on ? 'assinatura.cortesia_ligada' : 'assinatura.cortesia_desligada', targetType: 'tenant', targetId: tenantId, ip: a.ip });
}
