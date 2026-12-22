import 'server-only';
import type { Tx } from '../db';
import { audit } from '../audit';
import { AppError } from '../errors';

/** Prazo para avaliar, contado da criação do pedido. */
export const REVIEW_WINDOW_DAYS = 30;
/** O cardápio só mostra a média a partir desta quantidade (poucas notas enganam). */
export const MIN_PUBLIC_REVIEWS = 3;

export interface OrderReview { rating: number; comment: string; createdAt: Date }

/** Avaliação já feita para o pedido (ou null). Escopo de plataforma: o pedido vem do link assinado. */
export async function reviewForOrder(tx: Tx, orderId: string): Promise<OrderReview | null> {
  const [r] = await tx<{ rating: number; comment: string; created_at: Date }[]>`
    SELECT rating, comment, created_at FROM order_reviews WHERE order_id = ${orderId}`;
  return r ? { rating: r.rating, comment: r.comment, createdAt: r.created_at } : null;
}

/** O pedido ainda pode ser avaliado? Concluído, não é teste e dentro do prazo. */
export async function canReview(tx: Tx, orderId: string): Promise<boolean> {
  const [o] = await tx<{ ok: boolean }[]>`
    SELECT (status = 'concluido' AND NOT is_test AND created_at > now() - make_interval(days => ${REVIEW_WINDOW_DAYS})) AS ok
    FROM orders WHERE id = ${orderId}`;
  return !!o?.ok;
}

/**
 * Grava a avaliação do cliente. Uma por pedido (a segunda é recusada). Escopo de plataforma,
 * chamada só com o id que saiu do link assinado do pedido. Auditoria sem o comentário (texto livre).
 */
export async function submitReview(tx: Tx, orderId: string, rating: number, comment: string) {
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new AppError('invalido', 'Escolha de 1 a 5 estrelas.');
  const text = comment.trim().slice(0, 500);
  const [o] = await tx<{ tenant_id: string; store_id: string; status: string; is_test: boolean; recent: boolean }[]>`
    SELECT tenant_id, store_id, status, is_test, created_at > now() - make_interval(days => ${REVIEW_WINDOW_DAYS}) AS recent
    FROM orders WHERE id = ${orderId} FOR UPDATE`;
  if (!o) throw new AppError('nao_encontrado', 'Pedido não encontrado.');
  if (o.status !== 'concluido' || o.is_test) throw new AppError('conflito', 'Dá para avaliar depois que o pedido for concluído.');
  if (!o.recent) throw new AppError('conflito', `O prazo para avaliar este pedido (${REVIEW_WINDOW_DAYS} dias) já passou.`);
  const [row] = await tx`
    INSERT INTO order_reviews(order_id, tenant_id, store_id, rating, comment)
    VALUES (${orderId}, ${o.tenant_id}, ${o.store_id}, ${rating}, ${text})
    ON CONFLICT (order_id) DO NOTHING RETURNING order_id`;
  if (!row) throw new AppError('conflito', 'Este pedido já foi avaliado. Obrigado!');
  await audit(tx, { tenantId: o.tenant_id, action: 'avaliacao.recebida', targetType: 'order', targetId: orderId, metadata: { nota: rating, comentario: text.length > 0 } });
}

/** Média e quantidade das avaliações da loja (para o cardápio). */
export async function storeRating(tx: Tx, storeId: string): Promise<{ average: number; count: number }> {
  const [r] = await tx<{ avg: string | null; n: number }[]>`
    SELECT avg(rating)::numeric(3,2)::text AS avg, count(*)::int AS n FROM order_reviews WHERE store_id = ${storeId}`;
  return { average: r.avg ? Number(r.avg) : 0, count: r.n };
}

export interface ReviewRow { orderNumber: number; rating: number; comment: string; createdAt: Date }

/** Avaliações da loja para o painel (dentro de withTenant). Sem nome nem telefone do cliente. */
export async function listReviews(tx: Tx, storeId: string, limit = 100): Promise<{ rows: ReviewRow[]; average: number; count: number; byStar: number[] }> {
  const rows = await tx<{ number: number; rating: number; comment: string; created_at: Date }[]>`
    SELECT o.number, r.rating, r.comment, r.created_at FROM order_reviews r JOIN orders o ON o.id = r.order_id AND o.store_id = r.store_id
    WHERE r.store_id = ${storeId} ORDER BY r.created_at DESC LIMIT ${limit}`;
  const stars = await tx<{ rating: number; n: number }[]>`SELECT rating, count(*)::int AS n FROM order_reviews WHERE store_id = ${storeId} GROUP BY rating`;
  const byStar = [1, 2, 3, 4, 5].map(s => stars.find(x => x.rating === s)?.n ?? 0);
  const count = byStar.reduce((a, b) => a + b, 0);
  const average = count ? Math.round((byStar.reduce((a, n, i) => a + n * (i + 1), 0) / count) * 100) / 100 : 0;
  return { rows: rows.map(r => ({ orderNumber: r.number, rating: r.rating, comment: r.comment, createdAt: r.created_at })), average, count, byStar };
}
