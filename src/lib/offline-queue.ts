/**
 * Fila de vendas do PDV feitas sem internet. Fica no próprio aparelho (localStorage), separada por loja.
 * Cada venda tem a chave de idempotência gerada no aparelho: reenviar a mesma venda nunca cria duas
 * (o servidor devolve a venda já registrada). Preço e total são conferidos de novo no servidor no envio.
 */
export interface QueuedSale {
  /** Chave de idempotência da venda (também identifica o item na fila). */
  key: string;
  payload: Record<string, unknown> & { idempotencyKey: string; expectedTotalCents: number };
  createdAt: string;
  /** Recusada pelo servidor (ex.: preço mudou). Fica para a pessoa conferir e descartar. */
  error?: string;
}

const KEY = (storeId: string) => `pdv-fila:${storeId}`;

export function readQueue(storeId: string): QueuedSale[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY(storeId)) ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch { return []; }
}

export function writeQueue(storeId: string, q: QueuedSale[]) {
  if (q.length) localStorage.setItem(KEY(storeId), JSON.stringify(q));
  else localStorage.removeItem(KEY(storeId));
}

export function enqueue(storeId: string, sale: QueuedSale) {
  const q = readQueue(storeId);
  if (!q.some(s => s.key === sale.key)) writeQueue(storeId, [...q, sale]);
}

export type SendResult = { ok: true } | { ok: false; error: string; network?: boolean };

/**
 * Envia a fila em ordem. Para no primeiro erro de rede (tenta de novo depois).
 * Erro do servidor (ex.: preço mudou) marca a venda para conferência e segue com as outras.
 */
export async function flushQueue(storeId: string, send: (payload: QueuedSale['payload']) => Promise<SendResult>) {
  let sent = 0;
  for (const item of readQueue(storeId)) {
    if (item.error) continue;
    let r: SendResult;
    try { r = await send(item.payload); } catch { r = { ok: false, error: 'rede', network: true }; }
    if (!r.ok && r.network) break;
    const q = readQueue(storeId);
    if (r.ok) { writeQueue(storeId, q.filter(s => s.key !== item.key)); sent++; }
    else writeQueue(storeId, q.map(s => s.key === item.key ? { ...s, error: r.error } : s));
  }
  return { sent, left: readQueue(storeId) };
}
