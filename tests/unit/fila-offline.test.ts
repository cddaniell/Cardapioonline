import { beforeEach, describe, expect, it } from 'vitest';
import { enqueue, flushQueue, readQueue, type QueuedSale } from '@/lib/offline-queue';

// localStorage mínimo para o teste (no navegador é o de verdade).
const mem = new Map<string, string>();
globalThis.localStorage = {
  getItem: k => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, String(v)), removeItem: k => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, get length() { return mem.size; },
} as Storage;

const sale = (key: string, cents = 1000): QueuedSale => ({ key, createdAt: new Date().toISOString(), payload: { idempotencyKey: key, expectedTotalCents: cents } });

describe('fila de vendas sem internet', () => {
  beforeEach(() => mem.clear());

  it('guarda por loja e não duplica a mesma venda', () => {
    enqueue('loja-a', sale('1'));
    enqueue('loja-a', sale('1'));
    enqueue('loja-b', sale('2'));
    expect(readQueue('loja-a').map(s => s.key)).toEqual(['1']);
    expect(readQueue('loja-b').map(s => s.key)).toEqual(['2']);
  });

  it('envia em ordem, tira as aceitas e para no erro de rede', async () => {
    for (const k of ['1', '2', '3']) enqueue('l', sale(k));
    const seen: string[] = [];
    const r = await flushQueue('l', async p => {
      seen.push(p.idempotencyKey);
      if (p.idempotencyKey === '2') throw new TypeError('Failed to fetch');
      return { ok: true };
    });
    expect(seen).toEqual(['1', '2']);
    expect(r.sent).toBe(1);
    expect(r.left.map(s => s.key)).toEqual(['2', '3']);
  });

  it('venda recusada pelo servidor fica marcada para conferir e não é reenviada', async () => {
    enqueue('l', sale('1')); enqueue('l', sale('2'));
    await flushQueue('l', async p => p.idempotencyKey === '1' ? { ok: false, error: 'Os preços mudaram.' } : { ok: true });
    expect(readQueue('l')).toEqual([expect.objectContaining({ key: '1', error: 'Os preços mudaram.' })]);
    let calls = 0;
    await flushQueue('l', async () => { calls++; return { ok: true }; });
    expect(calls).toBe(0);
  });

  it('fila corrompida no aparelho não quebra o PDV', () => {
    localStorage.setItem('pdv-fila:x', '{quebrado');
    expect(readQueue('x')).toEqual([]);
  });
});
