import type { Tx } from '../db';
import { AppError } from '../errors';
import { audit } from '../audit';
import { DUMMY_HASH, hashPassword, verifyPassword } from '../auth/password';
import { hashToken, newToken } from '../auth/tokens';
import { CUSTOMER_TERMS_VERSION } from '@/lib/legal';

/**
 * Conta do cliente final (quem pede pelo cardápio online). Separada das contas de donos e
 * funcionários: nunca dá acesso a painel. Uma conta vale para todas as lojas.
 *
 * Regras:
 * - A conta só nasce com o aceite dos termos do cliente e da política de privacidade; o aceite fica
 *   gravado com versão, data, IP e navegador numa tabela só de inserção.
 * - Mudou a versão dos termos: o cliente aceita de novo antes do próximo pedido.
 * - Conta bloqueada pela plataforma não entra nem pede; conta bloqueada por uma loja não pede nela.
 * - Até 3 pedidos em andamento por conta em cada loja (contra trote em série).
 */
/** "Manter conectado" do cliente: vale por 180 dias sem uso e se renova a cada acesso. */
export const CUSTOMER_SESSION_DAYS = 180;
export const CUSTOMER_SHORT_HOURS = 12;
export const MAX_OPEN_ORDERS_PER_STORE = 3;

export interface CustomerSession {
  sessionId: string; accountId: string; name: string; email: string; phone: string | null; termsVersion: string | null;
}

export interface Proof { ip?: string | null; userAgent?: string | null }

export const needsCustomerTerms = (version: string | null | undefined) => version !== CUSTOMER_TERMS_VERSION;

export async function recordCustomerAcceptance(tx: Tx, accountId: string, context: 'cadastro' | 'novo_aceite', proof: Proof) {
  await tx`UPDATE customer_accounts SET terms_version = ${CUSTOMER_TERMS_VERSION}, terms_accepted_at = now() WHERE id = ${accountId}`;
  await tx`INSERT INTO customer_term_acceptances (account_id, version, context, ip, user_agent)
    VALUES (${accountId}, ${CUSTOMER_TERMS_VERSION}, ${context}, ${proof.ip ?? null}, ${proof.userAgent?.slice(0, 300) ?? null})`;
  await audit(tx, { action: 'cliente.termos_aceitos', targetType: 'customer_account', targetId: accountId, metadata: { versao: CUSTOMER_TERMS_VERSION, momento: context }, ip: proof.ip });
}

export async function registerCustomer(tx: Tx, d: { name: string; email: string; phone: string; password: string }, proof: Proof): Promise<string> {
  const [exists] = await tx`SELECT 1 FROM customer_accounts WHERE email = ${d.email}`;
  if (exists) throw new AppError('conflito', 'Já existe uma conta com este e-mail. Toque em "Entrar" e use sua senha.');
  const [row] = await tx<{ id: string }[]>`
    INSERT INTO customer_accounts (name, email, phone, password_hash)
    VALUES (${d.name}, ${d.email}, ${d.phone}, ${await hashPassword(d.password)}) RETURNING id`;
  await recordCustomerAcceptance(tx, row.id, 'cadastro', proof);
  await audit(tx, { action: 'cliente.conta_criada', targetType: 'customer_account', targetId: row.id, ip: proof.ip });
  return row.id;
}

/** Confere e-mail e senha gastando o mesmo tempo quando o e-mail não existe (não revela quem tem conta). */
export async function checkCustomerCredentials(tx: Tx, email: string, password: string): Promise<string | null> {
  const [a] = await tx<{ id: string; password_hash: string | null; status: string }[]>`
    SELECT id, password_hash, status FROM customer_accounts WHERE email = ${email} AND deleted_at IS NULL`;
  const ok = await verifyPassword(password, a?.password_hash ?? DUMMY_HASH);
  if (!a || !ok) return null;
  if (a.status !== 'ativo') throw new AppError('proibido', 'Esta conta está bloqueada. Fale com o suporte da plataforma.');
  await tx`UPDATE customer_accounts SET last_login_at = now() WHERE id = ${a.id}`;
  return a.id;
}

export async function createCustomerSession(tx: Tx, accountId: string, userAgent?: string | null, remember = true) {
  const { token, hash } = newToken();
  const ttl = remember ? `${CUSTOMER_SESSION_DAYS} days` : `${CUSTOMER_SHORT_HOURS} hours`;
  await tx`INSERT INTO customer_sessions (account_id, token_hash, user_agent, expires_at, remember)
    VALUES (${accountId}, ${hash}, ${userAgent?.slice(0, 300) ?? null}, now() + ${ttl}::interval, ${remember})`;
  return token;
}

export async function findCustomerSession(tx: Tx, token: string): Promise<CustomerSession | null> {
  const [s] = await tx`
    SELECT s.id, s.last_seen_at, a.id AS account_id, a.name, a.email, a.phone, a.terms_version
    FROM customer_sessions s JOIN customer_accounts a ON a.id = s.account_id
    WHERE s.token_hash = ${hashToken(token)} AND s.revoked_at IS NULL AND s.expires_at > now()
      AND a.status = 'ativo' AND a.deleted_at IS NULL`;
  if (!s) return null;
  if (Date.now() - new Date(s.last_seen_at).getTime() > 5 * 60_000) {
    await tx`UPDATE customer_sessions SET last_seen_at = now(),
      expires_at = CASE WHEN remember THEN greatest(expires_at, now() + ${CUSTOMER_SESSION_DAYS + ' days'}::interval) ELSE expires_at END
      WHERE id = ${s.id}`;
  }
  return { sessionId: s.id, accountId: s.account_id, name: s.name, email: s.email, phone: s.phone ?? null, termsVersion: s.terms_version ?? null };
}

export async function revokeCustomerSession(tx: Tx, sessionId: string) {
  await tx`UPDATE customer_sessions SET revoked_at = now() WHERE id = ${sessionId} AND revoked_at IS NULL`;
}

export async function issueCustomerReset(tx: Tx, email: string): Promise<string | null> {
  const [a] = await tx`SELECT id FROM customer_accounts WHERE email = ${email} AND status = 'ativo' AND deleted_at IS NULL`;
  if (!a) return null;
  await tx`UPDATE customer_tokens SET used_at = now() WHERE account_id = ${a.id} AND used_at IS NULL`;
  const { token, hash } = newToken();
  await tx`INSERT INTO customer_tokens (account_id, purpose, token_hash, expires_at) VALUES (${a.id}, 'redefinir_senha', ${hash}, now() + interval '30 minutes')`;
  return token;
}

export async function resetCustomerPassword(tx: Tx, token: string, password: string) {
  const [row] = await tx<{ account_id: string }[]>`
    UPDATE customer_tokens SET used_at = now()
    WHERE token_hash = ${hashToken(token)} AND purpose = 'redefinir_senha' AND used_at IS NULL AND expires_at > now()
    RETURNING account_id`;
  if (!row) throw new AppError('invalido', 'Link inválido ou expirado. Peça um novo.');
  await tx`UPDATE customer_accounts SET password_hash = ${await hashPassword(password)} WHERE id = ${row.account_id}`;
  await tx`UPDATE customer_sessions SET revoked_at = now() WHERE account_id = ${row.account_id} AND revoked_at IS NULL`;
  await audit(tx, { action: 'cliente.senha_redefinida', targetType: 'customer_account', targetId: row.account_id });
}

/**
 * Exclusão da conta pelo próprio cliente (LGPD): apaga nome, e-mail, telefone e senha e encerra as
 * sessões. Os pedidos continuam na loja (obrigação fiscal e de defesa), com o que já estava neles.
 * A prova do aceite dos termos é mantida.
 */
export async function deleteCustomerAccount(tx: Tx, accountId: string, password: string, ip?: string | null) {
  const [a] = await tx<{ password_hash: string | null; google_subject: string | null }[]>`SELECT password_hash, google_subject FROM customer_accounts WHERE id = ${accountId} AND deleted_at IS NULL FOR UPDATE`;
  if (!a) throw new AppError('invalido', 'A senha não confere.');
  // Conta só com Google (sem senha): a sessão aberta e o "EXCLUIR" bastam.
  const googleOnly = !a.password_hash && !!a.google_subject;
  if (!googleOnly && !(await verifyPassword(password, a.password_hash ?? DUMMY_HASH))) throw new AppError('invalido', 'A senha não confere.');
  await tx`UPDATE customer_accounts SET name = 'Conta excluída', email = ${`excluida-${accountId}@contas.invalid`}, phone = NULL,
    password_hash = NULL, google_subject = NULL, deleted_at = now() WHERE id = ${accountId}`;
  await tx`UPDATE customer_sessions SET revoked_at = now() WHERE account_id = ${accountId} AND revoked_at IS NULL`;
  await audit(tx, { action: 'cliente.conta_excluida', targetType: 'customer_account', targetId: accountId, ip });
}

/** Confere se a conta pode pedir nesta loja agora. Chamado dentro da transação que grava o pedido. */
export async function assertCustomerCanOrder(tx: Tx, accountId: string, storeId: string) {
  const [a] = await tx`SELECT status, terms_version, deleted_at FROM customer_accounts WHERE id = ${accountId}`;
  if (!a || a.deleted_at || a.status !== 'ativo') throw new AppError('proibido', 'Esta conta não pode fazer pedidos. Fale com o suporte da plataforma.');
  if (needsCustomerTerms(a.terms_version)) throw new AppError('proibido', 'Atualizamos os termos do cliente. Atualize a página e aceite os termos para continuar.');
  const [blocked] = await tx`SELECT 1 FROM store_customer_blocks WHERE store_id = ${storeId} AND account_id = ${accountId}`;
  if (blocked) throw new AppError('proibido', 'Esta loja não está aceitando pedidos desta conta. Fale diretamente com a loja.');
  const [{ n }] = await tx`SELECT count(*)::int AS n FROM orders WHERE store_id = ${storeId} AND customer_account_id = ${accountId}
    AND status NOT IN ('concluido', 'cancelado')`;
  if (n >= MAX_OPEN_ORDERS_PER_STORE)
    throw new AppError('limite', `Você já tem ${n} pedidos em andamento nesta loja. Aguarde a loja concluir um deles para pedir de novo.`);
}

export interface CustomerOrder { id: string; number: number; storeName: string; slug: string; totalCents: number; status: string; createdAt: Date }

/** Pedidos da própria conta, em todas as lojas (mais novos primeiro). */
export async function customerOrders(tx: Tx, accountId: string, limit = 30): Promise<CustomerOrder[]> {
  const rows = await tx`
    SELECT o.id, o.number, s.name AS store_name, s.slug, o.total_cents, o.status, o.created_at
    FROM orders o JOIN stores s ON s.id = o.store_id
    WHERE o.customer_account_id = ${accountId} ORDER BY o.created_at DESC LIMIT ${limit}`;
  return rows.map(r => ({ id: r.id, number: r.number, storeName: r.store_name, slug: r.slug, totalCents: Number(r.total_cents), status: r.status, createdAt: r.created_at }));
}

/** A loja bloqueia (ou libera) a conta de cliente de um pedido dela. Feito no escopo da loja (RLS). */
export async function setStoreCustomerBlock(tx: Tx, ctx: { tenantId: string; storeId: string; userId: string; ip?: string | null },
  orderId: string, block: boolean, reason?: string) {
  const [o] = await tx`SELECT customer_account_id FROM orders WHERE id = ${orderId} AND store_id = ${ctx.storeId}`;
  if (!o) throw new AppError('nao_encontrado', 'Pedido não encontrado.');
  if (!o.customer_account_id) throw new AppError('invalido', 'Este pedido não foi feito com conta de cliente.');
  if (block) {
    const r = (reason ?? '').trim();
    if (r.length < 3 || r.length > 300) throw new AppError('invalido', 'Explique o motivo do bloqueio (de 3 a 300 letras).');
    await tx`INSERT INTO store_customer_blocks (tenant_id, store_id, account_id, reason, created_by)
      VALUES (${ctx.tenantId}, ${ctx.storeId}, ${o.customer_account_id}, ${r}, ${ctx.userId})
      ON CONFLICT (store_id, account_id) DO UPDATE SET reason = EXCLUDED.reason, created_by = EXCLUDED.created_by, created_at = now()`;
  } else {
    await tx`DELETE FROM store_customer_blocks WHERE store_id = ${ctx.storeId} AND account_id = ${o.customer_account_id}`;
  }
  await audit(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, action: block ? 'cliente.bloqueado_pela_loja' : 'cliente.liberado_pela_loja',
    targetType: 'order', targetId: orderId, ip: ctx.ip });
}

export async function storeCustomerBlocked(tx: Tx, storeId: string, orderId: string): Promise<{ hasAccount: boolean; blocked: boolean; reason: string | null }> {
  const [r] = await tx`SELECT o.customer_account_id, b.reason FROM orders o
    LEFT JOIN store_customer_blocks b ON b.store_id = o.store_id AND b.account_id = o.customer_account_id
    WHERE o.id = ${orderId} AND o.store_id = ${storeId}`;
  return { hasAccount: !!r?.customer_account_id, blocked: !!r?.reason, reason: r?.reason ?? null };
}
