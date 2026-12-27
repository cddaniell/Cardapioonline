'use client';
import { useCallback, useEffect, useState } from 'react';
import type { CartSelection } from '@/lib/cart';

/**
 * Carrinho guardado só no celular do cliente (localStorage), um por loja.
 * Guarda apenas o que foi escolhido (ids e quantidades); preço é sempre recalculado.
 */
export type CartLine = CartSelection & { key: string };
const keyFor = (slug: string) => `carrinho:${slug}`;
const EVENT = 'carrinho:mudou';

function read(slug: string): CartLine[] {
  try {
    const v = JSON.parse(localStorage.getItem(keyFor(slug)) ?? '[]');
    return Array.isArray(v) ? v.filter(l => l && typeof l.productId === 'string' && Number.isInteger(l.quantity)) : [];
  } catch { return []; }
}

export function useCart(slug: string) {
  const [lines, setLines] = useState<CartLine[]>([]);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const sync = () => setLines(read(slug));
    sync(); setReady(true);
    window.addEventListener(EVENT, sync);
    window.addEventListener('storage', sync);
    return () => { window.removeEventListener(EVENT, sync); window.removeEventListener('storage', sync); };
  }, [slug]);
  const save = useCallback((next: CartLine[]) => {
    localStorage.setItem(keyFor(slug), JSON.stringify(next));
    setLines(next);
    window.dispatchEvent(new Event(EVENT));
  }, [slug]);
  return {
    lines, ready,
    add: (sel: CartSelection) => save([...read(slug), { ...sel, key: crypto.randomUUID() }]),
    setQty: (key: string, quantity: number) => save(read(slug).map(l => l.key === key ? { ...l, quantity } : l).filter(l => l.quantity > 0)),
    remove: (key: string) => save(read(slug).filter(l => l.key !== key)),
    /**
     * Contador do produto simples no cardápio (+ e −). Soma na linha "limpa" (sem tamanho, escolha nem
     * observação) em vez de criar uma linha a cada toque; ao tirar, mexe primeiro nessa linha e depois
     * na mais recente. Linha que chega a zero sai do carrinho.
     */
    bump: (productId: string, delta: 1 | -1) => {
      const cur = read(slug);
      const plain = (l: CartLine) => l.productId === productId && !l.sizeId && !l.options.length && !l.notes && !l.flavorIds?.length;
      let i = cur.findIndex(plain);
      if (delta < 0 && i < 0) i = cur.map(l => l.productId).lastIndexOf(productId);
      if (i < 0) {
        if (delta > 0) save([...cur, { productId, sizeId: null, options: [], quantity: 1, notes: '', key: crypto.randomUUID() }]);
        return;
      }
      save(cur.map((l, j) => j === i ? { ...l, quantity: Math.min(99, l.quantity + delta) } : l).filter(l => l.quantity > 0));
    },
    clear: () => save([]),
  };
}

/** Dados do cliente para a próxima compra, só neste aparelho. */
export interface SavedCustomer { name: string; phone: string; areaId: string; street: string; streetNumber: string; complement: string; reference: string }
export const loadCustomer = (): Partial<SavedCustomer> => { try { return JSON.parse(localStorage.getItem('cliente:v1') ?? '{}'); } catch { return {}; } };
export const saveCustomer = (c: SavedCustomer) => localStorage.setItem('cliente:v1', JSON.stringify(c));

/**
 * Último pedido feito NESTE aparelho, por loja, para o botão "Peça de novo".
 * Só ids e quantidades (como o carrinho): nada de nome, telefone ou endereço. Preço e
 * disponibilidade são conferidos de novo na vitrine e no servidor. Some depois de 90 dias.
 */
const lastKey = (slug: string) => `ultimo-pedido:${slug}`;
const LAST_TTL_MS = 90 * 24 * 60 * 60 * 1000;
export function saveLastOrder(slug: string, lines: CartLine[]) {
  try { localStorage.setItem(lastKey(slug), JSON.stringify({ at: Date.now(), lines: lines.map(({ key: _k, ...sel }) => sel) })); } catch { /* sem espaço: tudo bem */ }
}
export function loadLastOrder(slug: string): CartSelection[] {
  try {
    const v = JSON.parse(localStorage.getItem(lastKey(slug)) ?? 'null');
    if (!v || !Array.isArray(v.lines) || typeof v.at !== 'number' || Date.now() - v.at > LAST_TTL_MS) return [];
    return v.lines.filter((l: CartSelection) => l && typeof l.productId === 'string' && Number.isInteger(l.quantity) && l.quantity > 0);
  } catch { return []; }
}
