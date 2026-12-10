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
    clear: () => save([]),
  };
}

/** Dados do cliente para a próxima compra, só neste aparelho. */
export interface SavedCustomer { name: string; phone: string; areaId: string; street: string; streetNumber: string; complement: string; reference: string }
export const loadCustomer = (): Partial<SavedCustomer> => { try { return JSON.parse(localStorage.getItem('cliente:v1') ?? '{}'); } catch { return {}; } };
export const saveCustomer = (c: SavedCustomer) => localStorage.setItem('cliente:v1', JSON.stringify(c));
