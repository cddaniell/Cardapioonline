import { reverseOrderPoints } from '@/server/loyalty/service';
import { alertNewOrder } from '../push/service';
import 'server-only';
import { syncOrderStock } from '@/server/stock/service';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { withPlatform, withTenant, type Tx } from '../db';
import { AppError } from '../errors';
import { audit } from '../audit';
import { decrypt, encrypt } from '../crypto';
import { recordError } from '../monitoring';
import { asaas, asaasEnv, asaasProblem, PAID_STATUSES, REFUNDED_STATUSES, toCents, type AsaasPayment } from './asaas';
import { localDate } from '@/lib/hours';

/**
 * Pix online (Etapa 6).
 *
 * - A loja conecta a PRÓPRIA conta Asaas. A chave fica criptografada; o painel nunca a mostra de volta.
 * - A cobrança nasce na conta da loja e o valor inteiro fica com ela (não há taxa por pedido).
 *   ASAAS_PLATFORM_WALLET_ID continua sendo a chave geral do Pix online: sem ela, fica desligado
 *   para todas as lojas. O split só existe para cobranças antigas, com taxa prevista gravada.
 * - O pedido fica "aguardando pagamento" (não toca no painel) até o Asaas confirmar. A confirmação
 *   SEMPRE é conferida consultando a cobrança na API com a chave da loja, nunca só pelo corpo do aviso.
 * - Avisos (webhook) com token próprio por loja, guardado só como hash; cada aviso é processado uma vez.
 * - Não pago em 30 minutos: a cobrança é apagada no Asaas e o pedido é cancelado.
 * - Pedido pago e depois cancelado: o valor é devolvido ao cliente pelo Asaas.
 */
export const platformWalletId = () => process.env.ASAAS_PLATFORM_WALLET_ID?.trim() || null;
export const pixPlatformReady = () => !!platformWalletId() && !!process.env.APP_ENCRYPTION_KEY;
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

// Conta da loja ------------------------------------------------------------------------------

export interface Who { tenantId: string; userId: string; ip?: string | null }

export async function accountStatus(tx: Tx, storeId: string) {
  const [a] = await tx`SELECT environment, wallet_id, enabled, created_at, hook_id FROM store_payment_accounts WHERE store_id = ${storeId}`;
  return a ? { environment: a.environment as 'sandbox' | 'producao', walletId: a.wallet_id as string, enabled: a.enabled as boolean, connectedAt: a.created_at as Date } : null;
}

/**
 * Confere a chave no Asaas, cadastra o aviso de pagamento (webhook) na conta da loja e guarda tudo.
 * As chamadas ao Asaas acontecem antes de gravar: se o Asaas recusar, nada muda.
 */
export async function connectAccount(w: Who, storeId: string, d: { apiKey: string; email: string }, origin: string) {
  if (!pixPlatformReady()) throw new AppError('recurso_indisponivel', 'O Pix online ainda não foi ligado pela plataforma.');
  const hookId = crypto.randomUUID();
  const token = randomBytes(32).toString('hex');
  let walletId: string;
  try {
    walletId = await asaas.walletId(d.apiKey);
    if (walletId === platformWalletId()) throw new AppError('invalido', 'Esta é a conta da plataforma. Use a conta Asaas da sua loja.');
    await asaas.createWebhook(d.apiKey, { url: `${origin}/api/pagamentos/asaas/${hookId}`, email: d.email, authToken: token });
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw asaasProblem(err);
  }
  await withTenant(w.tenantId, async tx => {
    await tx`DELETE FROM store_payment_accounts WHERE store_id = ${storeId}`;
    await tx`INSERT INTO store_payment_accounts (tenant_id, store_id, environment, api_key_enc, wallet_id, hook_id, webhook_token_hash, connected_by)
      VALUES (${w.tenantId}, ${storeId}, ${asaasEnv()}, ${encrypt(d.apiKey)}, ${walletId}, ${hookId}, ${sha256(token)}, ${w.userId})`;
    await audit(tx, { tenantId: w.tenantId, actorUserId: w.userId, action: 'pagamento.conta_conectada', targetType: 'store', targetId: storeId, metadata: { provedor: 'asaas', ambiente: asaasEnv() }, ip: w.ip });
  });
  return { walletId };
}

export async function setPixEnabled(tx: Tx, storeId: string, w: Who, enabled: boolean) {
  const r = await tx`UPDATE store_payment_accounts SET enabled = ${enabled} WHERE store_id = ${storeId}`;
  if (r.count === 0) throw new AppError('nao_encontrado', 'Conecte a conta Asaas primeiro.');
  await audit(tx, { tenantId: w.tenantId, actorUserId: w.userId, action: enabled ? 'pagamento.pix_ligado' : 'pagamento.pix_desligado', targetType: 'store', targetId: storeId, ip: w.ip });
}

export async function disconnectAccount(tx: Tx, storeId: string, w: Who) {
  const [open] = await tx`SELECT count(*)::int AS n FROM order_payments WHERE store_id = ${storeId} AND status IN ('criando', 'pendente')`;
  if (open.n > 0) throw new AppError('conflito', 'Há Pix aguardando pagamento. Espere eles terminarem (até 30 minutos) para desconectar.');
  const r = await tx`DELETE FROM store_payment_accounts WHERE store_id = ${storeId}`;
  if (r.count === 0) throw new AppError('nao_encontrado', 'Nenhuma conta conectada.');
  await audit(tx, { tenantId: w.tenantId, actorUserId: w.userId, action: 'pagamento.conta_desconectada', targetType: 'store', targetId: storeId, ip: w.ip });
}

/** A loja aceita Pix online agora? (plataforma pronta + conta conectada e ligada + Pix aceito na loja). */
export async function storeAcceptsPixOnline(tx: Tx, storeId: string) {
  if (!pixPlatformReady()) return false;
  const [a] = await tx`SELECT 1 FROM store_payment_accounts a JOIN stores s ON s.id = a.store_id
    WHERE a.store_id = ${storeId} AND a.enabled AND s.pay_pix AND a.environment = ${asaasEnv()}`;
  return !!a;
}

// Cobrança ------------------------------------------------------------------------------------

interface PayRow {
  id: string; tenant_id: string; store_id: string; order_id: string; external_id: string | null; status: string; amount_cents: number;
  split_fee_cents: number; expires_at: Date; api_key_enc: string; order_number: number; order_status: string; customer_name: string;
  customer_phone: string; store_name: string; timezone: string;
}

async function loadPay(tx: Tx, where: { orderId?: string; externalId?: string; storeId?: string }, lock = false) {
  const [p] = await tx<PayRow[]>`
    SELECT p.*, a.api_key_enc, o.number AS order_number, o.status AS order_status, o.customer_name, o.customer_phone, s.name AS store_name, s.timezone
    FROM order_payments p
    JOIN orders o ON o.id = p.order_id AND o.store_id = p.store_id
    JOIN stores s ON s.id = p.store_id
    LEFT JOIN store_payment_accounts a ON a.store_id = p.store_id
    WHERE ${where.orderId ? tx`p.order_id = ${where.orderId}` : tx`p.external_id = ${where.externalId!} AND p.store_id = ${where.storeId!}`}
    ${lock ? tx`FOR UPDATE OF p, o` : tx``}`;
  return p ?? null;
}
const keyOf = (p: PayRow) => {
  if (!p.api_key_enc) throw new AppError('recurso_indisponivel', 'A conta Asaas da loja foi desconectada.');
  return decrypt(p.api_key_enc);
};

/**
 * Cria a cobrança Pix no Asaas para um pedido recém-gravado (status `criando`). Pode ser chamada de
 * novo sem duplicar: procura antes uma cobrança com a mesma referência (o id do pedido).
 * Se o Asaas falhar, o pedido é cancelado com um motivo claro para o cliente.
 */
export async function startCharge(orderId: string, cpf: string) {
  const p = await withPlatform(tx => loadPay(tx, { orderId }));
  if (!p) throw new AppError('nao_encontrado', 'Pedido não encontrado.');
  if (p.status !== 'criando') return;
  try {
    const key = keyOf(p);
    let remote = await asaas.findByReference(key, orderId);
    if (!remote) {
      const customer = await asaas.createCustomer(key, { name: p.customer_name, cpfCnpj: cpf, mobilePhone: p.customer_phone });
      const wallet = platformWalletId();
      remote = await asaas.createPixPayment(key, {
        customer: customer.id, valueCents: p.amount_cents, dueDate: localDate(new Date(), p.timezone), externalReference: orderId,
        description: `Pedido #${p.order_number} - ${p.store_name}`.slice(0, 500),
        split: wallet && p.split_fee_cents > 0 ? { walletId: wallet, feeCents: p.split_fee_cents } : null,
      });
    }
    if (toCents(remote.value) !== p.amount_cents) throw new AppError('conflito', 'O valor da cobrança no Asaas não confere com o pedido.');
    const qr = await asaas.pixQrCode(key, remote.id);
    await withPlatform(async tx => {
      await tx`UPDATE order_payments SET external_id = ${remote.id}, status = 'pendente', pix_payload = ${qr.payload.slice(0, 1000)},
        pix_image = ${qr.encodedImage.length <= 200000 ? qr.encodedImage : null} WHERE id = ${p.id} AND status = 'criando'`;
    });
  } catch (err) {
    const msg = err instanceof AppError ? err.message : asaasProblem(err).message;
    await withPlatform(async tx => {
      const locked = await loadPay(tx, { orderId }, true);
      if (!locked || locked.status !== 'criando') return;
      await tx`UPDATE order_payments SET status = 'falhou', failure = ${msg.slice(0, 300)} WHERE id = ${p.id}`;
      await cancelWaitingOrder(tx, locked, 'Não foi possível gerar o Pix. Faça o pedido de novo ou escolha pagar na entrega.');
    });
    if (!(err instanceof AppError)) await recordError(err, { source: 'tarefa', route: '/pix/startCharge' });
    throw new AppError('recurso_indisponivel', 'Não foi possível gerar o Pix agora. Tente de novo ou escolha pagar na entrega/retirada.');
  }
}

async function cancelWaitingOrder(tx: Tx, p: PayRow, reason: string) {
  if (p.order_status !== 'aguardando_pagamento') return;
  await tx`UPDATE orders SET status = 'cancelado', cancel_reason = ${reason} WHERE id = ${p.order_id} AND store_id = ${p.store_id}`;
  await syncOrderStock(tx, { tenantId: p.tenant_id, userId: null }, p.store_id, p.order_id);
  await tx`INSERT INTO order_status_history (tenant_id, store_id, order_id, from_status, to_status, reason)
    VALUES (${p.tenant_id}, ${p.store_id}, ${p.order_id}, 'aguardando_pagamento', 'cancelado', ${reason})`;
}

/**
 * Aplica a situação REAL da cobrança (lida da API) ao pedido. Idempotente.
 * Devolve `refundNeeded` quando o Pix foi pago depois de o pedido já estar cancelado.
 */
export async function applyRemote(tx: Tx, p: PayRow, remote: AsaasPayment) {
  if (remote.id !== p.external_id || (remote.externalReference && remote.externalReference !== p.order_id)) return { changed: false, refundNeeded: false };
  if (PAID_STATUSES.includes(remote.status) && ['criando', 'pendente', 'expirado', 'cancelado'].includes(p.status)) {
    if (toCents(remote.value) !== p.amount_cents) {
      await recordError(new Error('Valor pago no Pix diferente do pedido'), { source: 'tarefa', route: '/pix/applyRemote' });
      return { changed: false, refundNeeded: false };
    }
    await tx`UPDATE order_payments SET status = 'pago', paid_at = now(), failure = NULL WHERE id = ${p.id}`;
    if (p.order_status === 'aguardando_pagamento') {
      await tx`UPDATE orders SET status = 'novo' WHERE id = ${p.order_id} AND store_id = ${p.store_id}`;
      await tx`INSERT INTO order_status_history (tenant_id, store_id, order_id, from_status, to_status, reason)
        VALUES (${p.tenant_id}, ${p.store_id}, ${p.order_id}, 'aguardando_pagamento', 'novo', 'Pix confirmado')`;
    }
    await audit(tx, { tenantId: p.tenant_id, action: 'pagamento.pix_recebido', targetType: 'order', targetId: p.order_id, metadata: { numero: p.order_number, valor_centavos: p.amount_cents } });
    return { changed: true, refundNeeded: p.order_status === 'cancelado' };
  }
  if (REFUNDED_STATUSES.includes(remote.status) && p.status === 'pago') {
    await tx`SELECT id FROM orders WHERE id = ${p.order_id} AND store_id = ${p.store_id} FOR UPDATE`;
    await reverseOrderPoints(tx, p.store_id, p.order_id);
    await tx`UPDATE order_payments SET status = 'estornado', refunded_at = coalesce(refunded_at, now()) WHERE id = ${p.id}`;
    await audit(tx, { tenantId: p.tenant_id, action: 'pagamento.pix_devolvido', targetType: 'order', targetId: p.order_id, metadata: { numero: p.order_number } });
    return { changed: true, refundNeeded: false };
  }
  return { changed: false, refundNeeded: false };
}

/**
 * Confere a cobrança no Asaas e atualiza o pedido. Também encerra o Pix vencido (30 min):
 * apaga a cobrança no Asaas e cancela o pedido. Usada pela página do cliente ("Já paguei"),
 * pelo painel e pelo aviso do Asaas.
 */
export async function syncPayment(orderId: string, now = new Date()) {
  const p = await withPlatform(tx => loadPay(tx, { orderId }));
  if (!p || !p.external_id || !['pendente', 'pago', 'expirado', 'cancelado'].includes(p.status)) return p?.status ?? null;
  let remote: AsaasPayment;
  try { remote = await asaas.getPayment(keyOf(p), p.external_id); } catch (err) { await recordError(err, { source: 'tarefa', route: '/pix/sync' }); return p.status; }
  const r = await withPlatform(async tx => {
    const locked = (await loadPay(tx, { orderId }, true))!;
    const res = await applyRemote(tx, locked, remote);
    if (!res.changed && locked.status === 'pendente' && now > locked.expires_at && !PAID_STATUSES.includes(remote.status)) {
      await tx`UPDATE order_payments SET status = 'expirado' WHERE id = ${locked.id}`;
      await cancelWaitingOrder(tx, locked, 'O Pix não foi pago em 30 minutos.');
      return { ...res, expired: true };
    }
    return { ...res, expired: false };
  });
  if (r.changed && p.order_status === 'aguardando_pagamento') await alertNewOrder(p.tenant_id, { number: p.order_number, totalCents: p.amount_cents });
  if (r.expired) await asaas.deletePayment(keyOf(p), p.external_id).catch(() => {});
  if (r.refundNeeded) await refundPayment(orderId, 'Pix pago depois do cancelamento do pedido').catch(() => {});
  return (await withPlatform(tx => loadPay(tx, { orderId })))?.status ?? null;
}

/** Pix vencidos de uma loja (o painel chama a cada consulta; no máximo 5 por vez). */
export async function sweepExpired(storeId: string, now = new Date()) {
  const rows = await withPlatform(tx => tx`SELECT order_id FROM order_payments WHERE store_id = ${storeId} AND status = 'pendente' AND expires_at < ${now} ORDER BY expires_at LIMIT 5`);
  for (const r of rows) await syncPayment(r.order_id as string, now);
}

/**
 * Pedido cancelado pela loja: Pix pendente → apaga a cobrança; Pix pago → devolve ao cliente.
 * Roda depois de o cancelamento ser gravado. Se a devolução falhar, o painel mostra "Devolver Pix" para tentar de novo.
 */
export async function settleCancelledOrder(orderId: string) {
  const p = await withPlatform(tx => loadPay(tx, { orderId }));
  if (!p || p.order_status !== 'cancelado') return null;
  if (p.status === 'pendente' || p.status === 'criando') {
    if (p.external_id) await asaas.deletePayment(keyOf(p), p.external_id).catch(() => {});
    await withPlatform(tx => tx`UPDATE order_payments SET status = 'cancelado' WHERE id = ${p.id} AND status IN ('pendente', 'criando')`);
    return 'cancelado';
  }
  if (p.status === 'pago') return refundPayment(orderId, 'Pedido cancelado pela loja');
  return p.status;
}

export async function refundPayment(orderId: string, description: string) {
  const p = await withPlatform(tx => loadPay(tx, { orderId }));
  if (!p || p.status !== 'pago' || !p.external_id) return p?.status ?? null;
  if (p.order_status !== 'cancelado') throw new AppError('invalido', 'Só dá para devolver o Pix de pedido cancelado.');
  let remote: AsaasPayment;
  try { remote = await asaas.refund(keyOf(p), p.external_id, description); } catch (err) { throw asaasProblem(err); }
  await withPlatform(async tx => {
    const locked = (await loadPay(tx, { orderId }, true))!;
    if (!REFUNDED_STATUSES.includes(remote.status)) remote = { ...remote, status: 'REFUND_REQUESTED' };
    await applyRemote(tx, locked, remote);
  });
  return 'estornado';
}

// Aviso do Asaas (webhook) --------------------------------------------------------------------

const RELEVANT = ['PAYMENT_RECEIVED', 'PAYMENT_CONFIRMED', 'PAYMENT_OVERDUE', 'PAYMENT_DELETED', 'PAYMENT_REFUNDED'];

/**
 * Trata um aviso do Asaas. Respostas: 404 (loja desconhecida), 401 (token errado), 400 (corpo inválido),
 * 200 (processado, repetido ou ignorado). Erro inesperado → exceção (o Asaas tenta de novo).
 */
export async function handleWebhook(hookId: string, token: string | null, body: unknown): Promise<{ status: number; result: string }> {
  if (!/^[0-9a-f-]{36}$/i.test(hookId)) return { status: 404, result: 'desconhecido' };
  const acc = await withPlatform(async tx => (await tx`SELECT tenant_id, store_id, webhook_token_hash FROM store_payment_accounts WHERE hook_id = ${hookId}`)[0]);
  if (!acc) return { status: 404, result: 'desconhecido' };
  const a = Buffer.from(sha256(token ?? ''), 'hex'), b = Buffer.from(acc.webhook_token_hash as string, 'hex');
  if (!token || a.length !== b.length || !timingSafeEqual(a, b)) return { status: 401, result: 'token_invalido' };
  const ev = body as { id?: unknown; event?: unknown; payment?: { id?: unknown } } | null;
  if (!ev || typeof ev.id !== 'string' || typeof ev.event !== 'string') return { status: 400, result: 'invalido' };
  const eventId = ev.id.slice(0, 120), type = ev.event.slice(0, 60);
  const externalId = typeof ev.payment?.id === 'string' ? ev.payment.id.slice(0, 100) : null;

  const record = (tx: Tx, result: string) => tx`
    INSERT INTO payment_events (tenant_id, store_id, provider, event_id, event_type, external_id, result)
    VALUES (${acc.tenant_id}, ${acc.store_id}, 'asaas', ${eventId}, ${type}, ${externalId}, ${result})
    ON CONFLICT (provider, event_id) DO NOTHING RETURNING id`;

  const p = RELEVANT.includes(type) && externalId ? await withPlatform(tx => loadPay(tx, { externalId, storeId: acc.store_id })) : null;
  if (!p) {
    const ins = await withPlatform(tx => record(tx, RELEVANT.includes(type) ? 'cobranca_desconhecida' : 'ignorado'));
    return { status: 200, result: ins.length ? 'ignorado' : 'repetido' };
  }
  // Nunca confia no corpo: consulta a cobrança na API com a chave da loja.
  const remote = await asaas.getPayment(keyOf(p), p.external_id!);
  const out = await withPlatform(async tx => {
    const ins = await record(tx, 'processado');
    if (!ins.length) return { result: 'repetido', refundNeeded: false };
    const locked = (await loadPay(tx, { orderId: p.order_id }, true))!;
    const r = await applyRemote(tx, locked, remote);
    return { result: r.changed ? 'aplicado' : 'sem_mudanca', refundNeeded: r.refundNeeded };
  });
  if (out.refundNeeded) await refundPayment(p.order_id, 'Pix pago depois do cancelamento do pedido').catch(err => recordError(err, { source: 'tarefa', route: '/pix/webhook-refund' }));
  return { status: 200, result: out.result };
}

// Leitura ------------------------------------------------------------------------------------

export interface OrderPix { status: string; amountCents: number; payload: string | null; image: string | null; expiresAt: Date; paidAt: Date | null; refundedAt: Date | null; splitFeeCents: number }

export async function orderPix(tx: Tx, orderId: string): Promise<OrderPix | null> {
  const [p] = await tx`SELECT status, amount_cents, pix_payload, pix_image, expires_at, paid_at, refunded_at, split_fee_cents FROM order_payments WHERE order_id = ${orderId}`;
  return p ? { status: p.status, amountCents: p.amount_cents, payload: p.pix_payload, image: p.pix_image, expiresAt: p.expires_at, paidAt: p.paid_at, refundedAt: p.refunded_at, splitFeeCents: p.split_fee_cents } : null;
}

export const PIX_STATUS: Record<string, string> = {
  criando: 'Gerando Pix', pendente: 'Aguardando pagamento', pago: 'Pix pago', expirado: 'Pix vencido', cancelado: 'Pix cancelado', estornado: 'Pix devolvido', falhou: 'Pix não gerado',
};
