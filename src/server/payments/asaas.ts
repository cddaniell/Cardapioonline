import 'server-only';
import { AppError } from '../errors';

/**
 * Cliente mínimo da API v3 do Asaas (https://docs.asaas.com). Cada chamada usa a chave da conta
 * da LOJA (a cobrança nasce na conta dela). Não há taxa por pedido: o split só é enviado quando
 * uma cobrança antiga tem taxa prevista. Nada aqui grava no banco.
 *
 * Endereço: ASAAS_ENV=producao → api.asaas.com; qualquer outro valor → sandbox.
 * ASAAS_BASE_URL só serve para testes automáticos (servidor falso local).
 */
export type AsaasEnv = 'sandbox' | 'producao';
export const asaasEnv = (): AsaasEnv => (process.env.ASAAS_ENV === 'producao' ? 'producao' : 'sandbox');
// No Render (produção) o endereço de teste é ignorado: a chave da loja só vai para o Asaas de verdade.
const baseUrl = () => (!process.env.RENDER && process.env.ASAAS_BASE_URL) || (asaasEnv() === 'producao' ? 'https://api.asaas.com/v3' : 'https://api-sandbox.asaas.com/v3');

export class AsaasError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function call<T>(apiKey: string, method: 'GET' | 'POST' | 'DELETE', path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(baseUrl() + path, {
      method,
      headers: { access_token: apiKey, 'Content-Type': 'application/json', 'User-Agent': 'cardapio-online' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
      cache: 'no-store',
    });
  } catch {
    throw new AsaasError(0, 'Sem resposta do Asaas.');
  }
  const text = await res.text();
  const data = text ? safeJson(text) : null;
  if (!res.ok) {
    const desc = (data as { errors?: { description?: string }[] } | null)?.errors?.[0]?.description;
    throw new AsaasError(res.status, desc ? String(desc).slice(0, 200) : `Asaas respondeu ${res.status}.`);
  }
  return data as T;
}
const safeJson = (t: string) => { try { return JSON.parse(t); } catch { return null; } };

export interface AsaasPayment { id: string; status: string; value: number; externalReference: string | null; billingType: string }
export interface AsaasSubscription {
  id: string;
  customer: string;
  externalReference: string | null;
  value: number;
  cycle: string;
  status: string;
  deleted?: boolean;
}
export const PAID_STATUSES = ['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH'];
export const REFUNDED_STATUSES = ['REFUNDED', 'REFUND_REQUESTED', 'REFUND_IN_PROGRESS'];

export const asaas = {
  createMonthlySubscription(apiKey: string, input: { customer: string; cents: number; dueDate: string; reference: string; description: string }) {
    return call<AsaasSubscription>(apiKey, 'POST', '/subscriptions', {
      customer: input.customer, billingType: 'BOLETO', cycle: 'MONTHLY', value: input.cents / 100,
      nextDueDate: input.dueDate, externalReference: input.reference, description: input.description,
    });
  },
  getSubscription: (apiKey: string, id: string) =>
    call<AsaasSubscription>(apiKey, 'GET', `/subscriptions/${encodeURIComponent(id)}`),
  listSubscriptionPayments(apiKey: string, subscriptionId: string, offset: number) {
    const query = new URLSearchParams({ offset: String(offset), limit: '100' });
    return call<unknown>(apiKey, 'GET', `/subscriptions/${encodeURIComponent(subscriptionId)}/payments?${query}`);
  },
  listCustomerSubscriptions(apiKey: string, customer: string, reference: string) {
    const query = new URLSearchParams({ customer, externalReference: reference, limit: '20' });
    return call<{ data?: AsaasSubscription[] }>(apiKey, 'GET', '/subscriptions?' + query);
  },
  /** Carteira da conta dona da chave (também confere se a chave funciona). */
  async walletId(apiKey: string) {
    const r = await call<{ data?: { id: string }[] }>(apiKey, 'GET', '/wallets');
    const id = r?.data?.[0]?.id;
    if (!id) throw new AsaasError(502, 'O Asaas não informou a carteira desta conta.');
    return id;
  },
  createWebhook(apiKey: string, w: { url: string; email: string; authToken: string }) {
    return call<{ id: string }>(apiKey, 'POST', '/webhooks', {
      name: 'Cardápio Online - pedidos', url: w.url, email: w.email, enabled: true, interrupted: false, apiVersion: 3,
      authToken: w.authToken, sendType: 'SEQUENTIALLY',
      events: ['PAYMENT_RECEIVED', 'PAYMENT_CONFIRMED', 'PAYMENT_OVERDUE', 'PAYMENT_DELETED', 'PAYMENT_REFUNDED'],
    });
  },
  createCustomer(apiKey: string, c: { name: string; cpfCnpj: string; mobilePhone: string }) {
    return call<{ id: string }>(apiKey, 'POST', '/customers', { ...c, notificationDisabled: true });
  },
  createPixPayment(apiKey: string, p: { customer: string; valueCents: number; dueDate: string; externalReference: string; description: string; split: { walletId: string; feeCents: number } | null }) {
    return call<AsaasPayment>(apiKey, 'POST', '/payments', {
      customer: p.customer, billingType: 'PIX', value: p.valueCents / 100, dueDate: p.dueDate,
      externalReference: p.externalReference, description: p.description,
      ...(p.split && p.split.feeCents > 0 ? { split: [{ walletId: p.split.walletId, fixedValue: p.split.feeCents / 100 }] } : {}),
    });
  },
  async findByReference(apiKey: string, externalReference: string) {
    const r = await call<{ data?: AsaasPayment[] }>(apiKey, 'GET', `/payments?externalReference=${encodeURIComponent(externalReference)}`);
    return (r?.data ?? []).find(p => p.externalReference === externalReference && p.billingType === 'PIX') ?? null;
  },
  getPayment: (apiKey: string, id: string) => call<AsaasPayment>(apiKey, 'GET', `/payments/${encodeURIComponent(id)}`),
  pixQrCode: (apiKey: string, id: string) => call<{ encodedImage: string; payload: string; expirationDate?: string }>(apiKey, 'GET', `/payments/${encodeURIComponent(id)}/pixQrCode`),
  deletePayment: (apiKey: string, id: string) => call<unknown>(apiKey, 'DELETE', `/payments/${encodeURIComponent(id)}`),
  refund: (apiKey: string, id: string, description: string) => call<AsaasPayment>(apiKey, 'POST', `/payments/${encodeURIComponent(id)}/refund`, { description }),
};

/** Valor do Asaas (reais, número) → centavos, sem erro de arredondamento. */
export const toCents = (v: number) => Math.round(v * 100);

/** Mensagem segura para a tela a partir de um erro do Asaas. */
export function asaasProblem(err: unknown): AppError {
  if (err instanceof AsaasError) {
    if (err.status === 401) return new AppError('invalido', 'O Asaas recusou a chave. Confira se copiou a chave inteira da conta certa.');
    if (err.status === 0) return new AppError('recurso_indisponivel', 'O Asaas não respondeu. Tente de novo em instantes.');
    return new AppError('invalido', `O Asaas recusou: ${err.message}`);
  }
  return new AppError('recurso_indisponivel', 'Não foi possível falar com o Asaas agora.');
}
