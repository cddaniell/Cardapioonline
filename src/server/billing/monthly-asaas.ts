import 'server-only';
import { asaas, asaasEnv, toCents, type AsaasEnv, type AsaasSubscription } from '../payments/asaas';
import { withPlatform, type Tx } from '../db';
import { AppError } from '../errors';
import { audit } from '../audit';
import { monthlyPlan } from '@/lib/monthly-pricing';
import { z } from 'zod';
import type { MonthlyPaymentStatus } from '@/lib/monthly-payment';
import { localDate } from '@/lib/hours';

interface MonthlyRow {
  id: string;
  tenant_id: string;
  plan_code: string;
  price_cents: number;
  provider_env: AsaasEnv;
  provider_customer_id: string;
  provider_subscription_id: string | null;
  status: 'pendente' | 'ativa' | 'inativa' | 'divergente';
  first_due_date: string;
}

export function platformMonthlyReady() {
  return process.env.ASAAS_PLATFORM_BILLING_ENABLED === '1' && !!process.env.ASAAS_PLATFORM_API_KEY?.trim();
}

function config() {
  if (!platformMonthlyReady()) throw new AppError('recurso_indisponivel', 'Configure a conta Asaas da plataforma para operar mensalidades.');
  return { apiKey: process.env.ASAAS_PLATFORM_API_KEY!.trim(), env: asaasEnv() };
}

export async function currentMonthly(tx: Tx, tenantId: string) {
  const [row] = await tx<MonthlyRow[]>`
    SELECT * FROM platform_monthly_subscriptions WHERE tenant_id = ${tenantId} AND provider_env = ${asaasEnv()}`;
  return row ?? null;
}

const reference = (id: string) => 'cardapio-mensal:' + id;

export function classifySubscription(row: MonthlyRow, remote: AsaasSubscription): MonthlyRow['status'] {
  if (!remote?.id || remote.customer !== row.provider_customer_id || remote.externalReference !== reference(row.id) ||
    remote.cycle !== 'MONTHLY' || toCents(remote.value) !== row.price_cents ||
    (row.provider_subscription_id && remote.id !== row.provider_subscription_id)) return 'divergente';
  return !remote.deleted && remote.status === 'ACTIVE' ? 'ativa' : 'inativa';
}

async function saveResult(row: MonthlyRow, remote: AsaasSubscription, actorUserId: string) {
  const status = classifySubscription(row, remote);
  await withPlatform(async tx => {
    await tx`UPDATE platform_monthly_subscriptions SET status = ${status}, last_checked_at = now(),
      provider_subscription_id = coalesce(provider_subscription_id, ${status === 'divergente' ? null : remote.id})
      WHERE id = ${row.id}`;
    await audit(tx, { tenantId: row.tenant_id, actorUserId, action: 'mensalidade.asaas_conferida', targetType: 'platform_monthly_subscription',
      targetId: row.id, metadata: { status, ambiente: row.provider_env } });
  });
  return status;
}

export async function startMonthly(input: { tenantId: string; planCode: string; customerId: string; dueDate: string; actorUserId: string }) {
  const { apiKey, env } = config();
  const plan = monthlyPlan(input.planCode);
  if (!plan || input.dueDate < localDate(new Date(), 'America/Sao_Paulo'))
    throw new AppError('invalido', 'Selecione o plano e uma data de vencimento válida.');
  const row = await withPlatform(async tx => {
    const [created] = await tx<MonthlyRow[]>`
      INSERT INTO platform_monthly_subscriptions (tenant_id, plan_code, price_cents, provider_env, provider_customer_id, first_due_date)
      SELECT id, ${plan.code}, ${plan.cents}, ${env}, ${input.customerId}, ${input.dueDate}
      FROM tenants WHERE id = ${input.tenantId} AND status = 'ativo' AND deleted_at IS NULL
      ON CONFLICT (tenant_id, provider_env) DO NOTHING RETURNING *`;
    if (created) await audit(tx, { tenantId: created.tenant_id, actorUserId: input.actorUserId, action: 'mensalidade.asaas_solicitada',
      targetType: 'platform_monthly_subscription', targetId: created.id, metadata: { plano: plan.code, ambiente: env } });
    return created;
  });
  if (!row) throw new AppError('conflito', 'Já existe uma solicitação neste ambiente ou a loja está inativa.');
  try {
    const remote = await asaas.createMonthlySubscription(apiKey, {
      customer: row.provider_customer_id, cents: row.price_cents, dueDate: input.dueDate,
      reference: reference(row.id), description: 'Cardápio Online · ' + plan.name,
    });
    return await saveResult(row, remote, input.actorUserId);
  } catch {
    // Uma resposta perdida pode esconder uma assinatura criada. O botão de conferência consulta o Asaas.
    throw new AppError('recurso_indisponivel', 'Envio sem confirmação. Confira o registro no Asaas antes de solicitar nova cobrança.');
  }
}

const providerPayment = z.object({
  id: z.string().regex(/^pay_[a-zA-Z0-9_-]{1,80}$/),
  customer: z.string(),
  subscription: z.string(),
  dueDate: z.iso.date(),
  value: z.number().nonnegative().max(21474836.47),
  status: z.string(),
  deleted: z.boolean().optional(),
});

const paymentPage = z.object({ hasMore: z.boolean(), data: z.array(providerPayment).max(100) });
type ProviderPayment = z.infer<typeof providerPayment>;

export function classifyMonthlyPayment(payment: ProviderPayment, expectedCents: number): MonthlyPaymentStatus {
  if (toCents(payment.value) !== expectedCents) return 'divergente';
  if (payment.deleted) return 'cancelada';
  switch (payment.status) {
    case 'PENDING': return 'pendente';
    case 'OVERDUE': return 'vencida';
    case 'CONFIRMED': return 'confirmada';
    case 'RECEIVED':
    case 'RECEIVED_IN_CASH': return 'recebida';
    case 'REFUND_REQUESTED':
    case 'REFUND_IN_PROGRESS': return 'estorno_em_andamento';
    case 'REFUNDED': return 'estornada';
    case 'DELETED': return 'cancelada';
    default: return 'em_verificacao';
  }
}

export async function listMonthlyPayments(tx: Tx, subscriptionId: string) {
  return tx<{ provider_payment_id: string; due_date: string; amount_cents: number; status: MonthlyPaymentStatus; checked_at: Date }[]>`
    SELECT provider_payment_id, due_date::text, amount_cents, status, checked_at FROM platform_monthly_payments
    WHERE subscription_id = ${subscriptionId}
    ORDER BY due_date DESC, provider_payment_id DESC LIMIT 24`;
}

export async function syncMonthlyPayments(row: MonthlyRow, apiKey: string, subscriptionId: string) {
  const checked = new Date();
  const payments = new Map<string, ProviderPayment>();
  let offset = 0;
  for (let pageIndex = 0; pageIndex < 10; pageIndex++) {
    const page = paymentPage.parse(await asaas.listSubscriptionPayments(apiKey, subscriptionId, offset));
    for (const payment of page.data) {
      if (payment.customer !== row.provider_customer_id || payment.subscription !== subscriptionId)
        throw new AppError('conflito', 'A parcela retornada pelo Asaas pertence a outra assinatura ou cliente.');
      payments.set(payment.id, payment);
    }
    if (!page.hasMore) break;
    if (pageIndex === 9 || page.data.length === 0)
      throw new AppError('recurso_indisponivel', 'A consulta de parcelas está incompleta. Confira o extrato no Asaas.');
    offset += page.data.length;
  }
  await saveMonthlyPayments(row, [...payments.values()], checked);
  return payments.size;
}

async function saveMonthlyPayments(row: MonthlyRow, payments: ProviderPayment[], checked: Date) {
  if (!payments.length) return;
  await withPlatform(async tx => {
    const entries = payments.map(payment => ({
      tenant_id: row.tenant_id, subscription_id: row.id, provider_payment_id: payment.id,
      due_date: payment.dueDate, amount_cents: toCents(payment.value),
      status: classifyMonthlyPayment(payment, row.price_cents), checked_at: checked,
    }));
    await tx`INSERT INTO platform_monthly_payments ${tx(entries, 'tenant_id', 'subscription_id', 'provider_payment_id', 'due_date', 'amount_cents', 'status', 'checked_at')}
      ON CONFLICT (subscription_id, provider_payment_id) DO UPDATE
      SET due_date = EXCLUDED.due_date, amount_cents = EXCLUDED.amount_cents, status = EXCLUDED.status, checked_at = EXCLUDED.checked_at
      WHERE platform_monthly_payments.checked_at <= EXCLUDED.checked_at`;
  });
}

/** O corpo do webhook identifica a parcela. Valor, vínculo e situação vêm da API do Asaas. */
export async function syncMonthlyPaymentNotice(paymentId: string, subscriptionHint?: string) {
  const { apiKey, env } = config();
  const row = await withPlatform(async tx => {
    const matches = await tx<MonthlyRow[]>`
      SELECT s.* FROM platform_monthly_subscriptions s
      WHERE s.provider_env = ${env} AND s.provider_subscription_id IS NOT NULL AND s.status <> 'divergente'
        AND (s.provider_subscription_id = ${subscriptionHint ?? null} OR EXISTS (
          SELECT 1 FROM platform_monthly_payments p WHERE p.subscription_id = s.id AND p.provider_payment_id = ${paymentId}
        )) LIMIT 2`;
    return matches.length === 1 ? matches[0] : null;
  });
  if (!row) return false;
  const checked = new Date();
  const payment = providerPayment.parse(await asaas.getPayment(apiKey, paymentId));
  if (payment.id !== paymentId || payment.customer !== row.provider_customer_id || payment.subscription !== row.provider_subscription_id)
    throw new AppError('conflito', 'O Asaas retornou uma parcela de outro cliente ou assinatura.');
  await saveMonthlyPayments(row, [payment], checked);
  return true;
}

async function resolveMonthly(apiKey: string, row: MonthlyRow) {
  if (row.provider_subscription_id) return asaas.getSubscription(apiKey, row.provider_subscription_id);
  const list = await asaas.listCustomerSubscriptions(apiKey, row.provider_customer_id, reference(row.id));
  const matching = (list.data ?? []).filter(item => item.externalReference === reference(row.id));
  return matching.length === 1 ? matching[0] : null;
}

export async function refreshMonthly(tenantId: string, actorUserId: string) {
  const { apiKey } = config();
  const row = await withPlatform(tx => currentMonthly(tx, tenantId));
  if (!row) throw new AppError('nao_encontrado', 'Nenhuma solicitação de mensalidade foi encontrada.');
  try {
    const remote = await resolveMonthly(apiKey, row);
    if (!remote) return null;
    const status = await saveResult(row, remote, actorUserId);
    const payments = status === 'divergente' ? 0 : await syncMonthlyPayments(row, apiKey, remote.id);
    return { status, payments };
  } catch {
    throw new AppError('recurso_indisponivel', 'A consulta ao Asaas falhou. Tente novamente em alguns instantes.');
  }
}
