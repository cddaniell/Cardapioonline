import 'server-only';
import { asaas, asaasEnv, toCents, type AsaasEnv, type AsaasSubscription } from '../payments/asaas';
import { withPlatform, type Tx } from '../db';
import { AppError } from '../errors';
import { audit } from '../audit';
import { monthlyPlan } from '@/lib/monthly-pricing';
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

export async function refreshMonthly(tenantId: string, actorUserId: string) {
  const { apiKey } = config();
  const row = await withPlatform(tx => currentMonthly(tx, tenantId));
  if (!row) throw new AppError('nao_encontrado', 'Nenhuma solicitação de mensalidade foi encontrada.');
  try {
    if (row.provider_subscription_id) return await saveResult(row, await asaas.getSubscription(apiKey, row.provider_subscription_id), actorUserId);
    const list = await asaas.listCustomerSubscriptions(apiKey, row.provider_customer_id, reference(row.id));
    const matching = (list.data ?? []).filter(item => item.externalReference === reference(row.id));
    if (matching.length !== 1) return null;
    return await saveResult(row, matching[0], actorUserId);
  } catch {
    throw new AppError('recurso_indisponivel', 'A consulta ao Asaas falhou. Tente novamente em alguns instantes.');
  }
}
