import type { Tx } from '../db';
import { AppError } from '../errors';
import { audit } from '../audit';
import { formatCents } from '@/lib/money';

/**
 * Caixa da loja (P1-2 da auditoria). Funções recebem `tx` com `withTenant` (RLS) e filtram por `store_id`.
 *
 * - Um caixa aberto por vez por loja (índice único parcial no banco).
 * - Dinheiro esperado na gaveta = fundo de troco + suprimentos − sangrias + vendas em DINHEIRO concluídas
 *   enquanto o caixa estava aberto (balcão, mesa, retirada e entrega; pedidos de teste não entram).
 *   Calculado sempre no servidor, nunca enviado pelo navegador.
 * - Sangria não pode passar do dinheiro esperado na gaveta.
 * - Fechamento: a pessoa conta o dinheiro; o sistema grava esperado, contado e diferença.
 *   Diferença diferente de zero exige explicação.
 * - Auditoria `caixa.*` só com valores.
 */
export interface Actor { tenantId: string; userId: string; ip?: string | null }

export interface CashSummary {
  openingCents: number; suppliesCents: number; withdrawalsCents: number;
  /** Vendas concluídas no período, por forma de pagamento. Pix online (pago pelo celular) separado. */
  sales: { dinheiro: number; cartao: number; pix: number; pixOnline: number; count: number };
  expectedCents: number;
}

async function summary(tx: Tx, storeId: string, s: { id: string; opened_at: Date; closed_at: Date | null; opening_cents: number }): Promise<CashSummary> {
  const [m] = await tx`
    SELECT coalesce(sum(amount_cents) FILTER (WHERE kind = 'suprimento'), 0)::int AS sup,
           coalesce(sum(amount_cents) FILTER (WHERE kind = 'sangria'), 0)::int AS san
    FROM cash_movements WHERE session_id = ${s.id} AND store_id = ${storeId}`;
  const until = s.closed_at ?? new Date('9999-12-31');
  const [v] = await tx`
    WITH done AS (
      SELECT o.id, o.payment_method, o.total_cents,
        EXISTS (SELECT 1 FROM order_payments p WHERE p.order_id = o.id AND p.store_id = o.store_id AND p.status = 'pago') AS online
      FROM orders o
      WHERE o.store_id = ${storeId} AND o.status = 'concluido' AND NOT o.is_test
        AND EXISTS (SELECT 1 FROM order_status_history h WHERE h.order_id = o.id AND h.store_id = o.store_id AND h.to_status = 'concluido'
                    AND h.created_at >= ${s.opened_at} AND h.created_at < ${until}))
    SELECT count(*)::int AS n,
      coalesce(sum(total_cents) FILTER (WHERE payment_method = 'dinheiro'), 0)::int AS dinheiro,
      coalesce(sum(total_cents) FILTER (WHERE payment_method = 'cartao'), 0)::int AS cartao,
      coalesce(sum(total_cents) FILTER (WHERE payment_method = 'pix' AND NOT online), 0)::int AS pix,
      coalesce(sum(total_cents) FILTER (WHERE online), 0)::int AS pix_online
    FROM done`;
  return {
    openingCents: s.opening_cents, suppliesCents: m.sup, withdrawalsCents: m.san,
    sales: { dinheiro: v.dinheiro, cartao: v.cartao, pix: v.pix, pixOnline: v.pix_online, count: v.n },
    expectedCents: s.opening_cents + m.sup - m.san + v.dinheiro,
  };
}

type SessionRow = { id: string; opened_at: Date; closed_at: Date | null; opening_cents: number; opened_by_name: string | null; closed_by_name: string | null;
  expected_cents: number | null; counted_cents: number | null; difference_cents: number | null; close_note: string };

const SESSION_COLS = (tx: Tx) => tx`s.id, s.opened_at, s.closed_at, s.opening_cents, s.expected_cents, s.counted_cents, s.difference_cents, s.close_note,
  (SELECT full_name FROM users WHERE id = s.opened_by) AS opened_by_name, (SELECT full_name FROM users WHERE id = s.closed_by) AS closed_by_name`;

async function details(tx: Tx, storeId: string, s: SessionRow) {
  const moves = await tx`
    SELECT m.id, m.kind, m.amount_cents, m.reason, m.created_at, u.full_name
    FROM cash_movements m LEFT JOIN users u ON u.id = m.created_by
    WHERE m.session_id = ${s.id} AND m.store_id = ${storeId} ORDER BY m.created_at, m.id`;
  return {
    id: s.id, openedAt: s.opened_at, closedAt: s.closed_at, openedBy: s.opened_by_name, closedBy: s.closed_by_name,
    countedCents: s.counted_cents, differenceCents: s.difference_cents, closeNote: s.close_note,
    summary: await summary(tx, storeId, s),
    movements: moves.map(m => ({ id: Number(m.id), kind: m.kind as 'sangria' | 'suprimento', amountCents: m.amount_cents as number, reason: m.reason as string, at: m.created_at as Date, by: m.full_name as string | null })),
  };
}
export type CashSession = Awaited<ReturnType<typeof details>>;

/** Caixa aberto agora (ou null). */
export async function currentSession(tx: Tx, storeId: string) {
  const [s] = await tx<SessionRow[]>`SELECT ${SESSION_COLS(tx)} FROM cash_sessions s WHERE s.store_id = ${storeId} AND s.closed_at IS NULL`;
  return s ? details(tx, storeId, s) : null;
}

export async function getSession(tx: Tx, storeId: string, id: string) {
  const [s] = await tx<SessionRow[]>`SELECT ${SESSION_COLS(tx)} FROM cash_sessions s WHERE s.id = ${id} AND s.store_id = ${storeId}`;
  return s ? details(tx, storeId, s) : null;
}

/** Caixas fechados (mais recentes primeiro). */
export async function listClosed(tx: Tx, storeId: string, limit = 30) {
  const rows = await tx<SessionRow[]>`SELECT ${SESSION_COLS(tx)} FROM cash_sessions s WHERE s.store_id = ${storeId} AND s.closed_at IS NOT NULL
    ORDER BY s.closed_at DESC LIMIT ${limit}`;
  return rows.map(r => ({ id: r.id, openedAt: r.opened_at, closedAt: r.closed_at!, closedBy: r.closed_by_name, expectedCents: r.expected_cents!, countedCents: r.counted_cents!, differenceCents: r.difference_cents! }));
}

export async function openSession(tx: Tx, storeId: string, a: Actor, openingCents: number) {
  await tx`SELECT 1 FROM stores WHERE id = ${storeId} AND deleted_at IS NULL FOR UPDATE`;
  const [open] = await tx`SELECT id FROM cash_sessions WHERE store_id = ${storeId} AND closed_at IS NULL`;
  if (open) throw new AppError('conflito', 'Já existe um caixa aberto. A tela foi atualizada.');
  const [s] = await tx`INSERT INTO cash_sessions (tenant_id, store_id, opened_by, opening_cents) VALUES (${a.tenantId}, ${storeId}, ${a.userId}, ${openingCents}) RETURNING id`;
  await audit(tx, { tenantId: a.tenantId, actorUserId: a.userId, action: 'caixa.aberto', targetType: 'cash_session', targetId: s.id, metadata: { fundo: openingCents }, ip: a.ip });
  return { id: s.id as string };
}

async function lockOpen(tx: Tx, storeId: string, id: string) {
  const [s] = await tx<SessionRow[]>`SELECT ${SESSION_COLS(tx)} FROM cash_sessions s WHERE s.id = ${id} AND s.store_id = ${storeId} FOR UPDATE OF s`;
  if (!s) throw new AppError('nao_encontrado', 'Caixa não encontrado.');
  if (s.closed_at) throw new AppError('conflito', 'Este caixa já foi fechado. A tela foi atualizada.');
  return s;
}

/** Sangria (tirar dinheiro da gaveta) ou suprimento (pôr dinheiro). */
export async function addMovement(tx: Tx, storeId: string, a: Actor, sessionId: string, kind: 'sangria' | 'suprimento', amountCents: number, reason: string) {
  const s = await lockOpen(tx, storeId, sessionId);
  if (kind === 'sangria') {
    const sum = await summary(tx, storeId, s);
    if (amountCents > sum.expectedCents) throw new AppError('invalido', 'A sangria passa do dinheiro que deveria estar na gaveta. Confira o valor.');
  }
  await tx`INSERT INTO cash_movements (tenant_id, store_id, session_id, kind, amount_cents, reason, created_by)
    VALUES (${a.tenantId}, ${storeId}, ${sessionId}, ${kind}, ${amountCents}, ${reason}, ${a.userId})`;
  await audit(tx, { tenantId: a.tenantId, actorUserId: a.userId, action: `caixa.${kind}`, targetType: 'cash_session', targetId: sessionId, metadata: { valor: amountCents }, ip: a.ip });
}

/** Fecha o caixa com o dinheiro contado. Diferença (sobra ou falta) exige explicação. */
export async function closeSession(tx: Tx, storeId: string, a: Actor, sessionId: string, countedCents: number, note: string) {
  const s = await lockOpen(tx, storeId, sessionId);
  const sum = await summary(tx, storeId, { ...s, closed_at: new Date() });
  const diff = countedCents - sum.expectedCents;
  if (diff !== 0 && note.trim().length < 3)
    throw new AppError('invalido', `${diff > 0 ? 'Sobraram' : 'Faltaram'} ${formatCents(Math.abs(diff))}. Conte de novo ou explique a diferença.`);
  await tx`UPDATE cash_sessions SET closed_at = now(), closed_by = ${a.userId}, expected_cents = ${sum.expectedCents}, counted_cents = ${countedCents},
    difference_cents = ${diff}, close_note = ${note.trim()} WHERE id = ${sessionId} AND store_id = ${storeId}`;
  await audit(tx, { tenantId: a.tenantId, actorUserId: a.userId, action: 'caixa.fechado', targetType: 'cash_session', targetId: sessionId,
    metadata: { esperado: sum.expectedCents, contado: countedCents, diferenca: diff }, ip: a.ip });
  return { expectedCents: sum.expectedCents, countedCents, differenceCents: diff };
}
