import { formatCents } from './money';

/**
 * Preço do carrinho. Função pura, usada nos dois lados:
 * - no celular, para mostrar o valor enquanto o cliente escolhe;
 * - no servidor, com o cardápio relido do banco, para gravar o pedido. Só o cálculo do servidor vale.
 * Dinheiro em centavos inteiros.
 */
export interface CartOption { groupId: string; itemId: string }
export interface CartSelection {
  productId: string;
  sizeId?: string | null;
  /** Pizza: todos os sabores, começando pelo produto escolhido. */
  flavorIds?: string[];
  options: CartOption[];
  quantity: number;
  notes?: string;
}

interface Item { id: string; name: string; priceCents: number }
/** Opção de adicional; `productId` quando a opção é um produto do cardápio (etapa de combo). */
interface OptionItem extends Item { productId?: string | null }
interface Group { id: string; name: string; min: number; max: number; items: OptionItem[] }
interface Product { id: string; name: string; priceCents: number; available: boolean; sizes: Item[]; groups: Group[] }
interface Category { kind: 'normal' | 'pizza'; maxFlavors: number; products: Product[] }
/** Pizza com vários sabores: o sabor mais caro, a média (proporcional para frações iguais) ou preço fixo (a pizza escolhida primeiro). */
export type PizzaRule = 'maior' | 'media' | 'fixo';
export const PIZZA_RULES: Record<PizzaRule, string> = { maior: 'o valor do sabor mais caro', media: 'a média dos sabores', fixo: 'o preço da pizza escolhida (os outros sabores não mudam o valor)' };
export interface PricingStore { pizzaRule: PizzaRule; categories: Category[] }

export interface PricedLine {
  productId: string; name: string; sizeName: string | null; unitCents: number; quantity: number; lineCents: number; notes: string;
  options: { groupName: string; optionName: string; priceCents: number; productId: string | null }[];
}

export const MAX_QTY = 50;
export const MAX_LINES = 50;
export const MAX_NOTES = 140;

/** Pizza com vários sabores: o mais caro, a média (arredondada para cima no centavo) ou o primeiro sabor (preço fixo). */
export function pizzaPrice(flavorPrices: number[], rule: PizzaRule): number {
  if (flavorPrices.length === 0) throw new Error('Pizza sem sabor.');
  if (rule === 'maior') return Math.max(...flavorPrices);
  if (rule === 'fixo') return flavorPrices[0];
  const sum = flavorPrices.reduce((s, p) => s + p, 0);
  return Math.ceil(sum / flavorPrices.length);
}

type Result<T> = { ok: true; value: T } | { ok: false; error: string };
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

export function findProduct(store: PricingStore, id: string) {
  for (const c of store.categories) { const p = c.products.find(x => x.id === id); if (p) return { product: p, category: c }; }
  return null;
}

export function priceSelection(store: PricingStore, sel: CartSelection): Result<PricedLine> {
  const found = findProduct(store, sel.productId);
  if (!found) return fail('Um item do carrinho saiu do cardápio.');
  const { product, category } = found;
  if (!product.available) return fail(`${product.name} está esgotado.`);
  if (!Number.isInteger(sel.quantity) || sel.quantity < 1 || sel.quantity > MAX_QTY) return fail(`Quantidade de ${product.name} inválida.`);
  const notes = (sel.notes ?? '').trim();
  if (notes.length > MAX_NOTES) return fail('Observação muito longa.');

  // Tamanho
  let size: Item | null = null;
  if (product.sizes.length) {
    size = product.sizes.find(s => s.id === sel.sizeId) ?? null;
    if (!size) return fail(`Escolha o tamanho de ${product.name}.`);
  } else if (sel.sizeId) return fail(`${product.name} não tem tamanhos.`);

  // Preço base (com pizza de vários sabores)
  let name = product.name;
  let base = size ? size.priceCents : product.priceCents;
  const flavors = sel.flavorIds ?? [];
  if (category.kind === 'pizza' && flavors.length > 0) {
    if (flavors[0] !== product.id) return fail('Sabores inválidos.');
    if (new Set(flavors).size !== flavors.length) return fail('Sabor repetido.');
    if (flavors.length > category.maxFlavors) return fail(`Escolha até ${category.maxFlavors} sabores.`);
    const prices: number[] = [];
    const names: string[] = [];
    for (const fid of flavors) {
      const f = category.products.find(p => p.id === fid);
      if (!f) return fail('Um sabor saiu do cardápio.');
      if (!f.available) return fail(`O sabor ${f.name} está esgotado.`);
      const fs = size ? f.sizes.find(s => s.name === size!.name) : null;
      if (size && !fs) return fail(`O sabor ${f.name} não tem o tamanho ${size.name}.`);
      prices.push(fs ? fs.priceCents : f.priceCents);
      names.push(f.name);
    }
    base = pizzaPrice(prices, store.pizzaRule);
    name = names.join(' / ');
  } else if (flavors.length > 0) return fail('Este produto não tem sabores.');

  // Adicionais
  const chosen: PricedLine['options'] = [];
  const seen = new Set<string>();
  for (const o of sel.options) {
    const key = `${o.groupId}:${o.itemId}`;
    if (seen.has(key)) return fail('Adicional repetido.');
    seen.add(key);
    if (!product.groups.some(g => g.id === o.groupId)) return fail(`Um adicional de ${product.name} não está mais disponível.`);
  }
  for (const g of product.groups) {
    const picks = sel.options.filter(o => o.groupId === g.id);
    if (picks.length < g.min) return fail(g.min === 1 ? `${product.name}: escolha ${g.name.toLowerCase()}.` : `${product.name}: escolha pelo menos ${g.min} em ${g.name}.`);
    if (picks.length > g.max) return fail(`${product.name}: no máximo ${g.max} em ${g.name}.`);
    for (const pk of picks) {
      const it = g.items.find(i => i.id === pk.itemId);
      if (!it) return fail(`${product.name}: uma opção de ${g.name} não está mais disponível.`);
      chosen.push({ groupName: g.name, optionName: it.name, priceCents: it.priceCents, productId: it.productId ?? null });
    }
  }
  const unit = base + chosen.reduce((s, o) => s + o.priceCents, 0);
  return { ok: true, value: { productId: product.id, name, sizeName: size?.name ?? null, unitCents: unit, quantity: sel.quantity, lineCents: unit * sel.quantity, notes, options: chosen } };
}

export interface Area { id: string; name: string; feeCents: number; minOrderCents: number; etaMinutes: number }
export interface Totals { lines: PricedLine[]; subtotalCents: number; deliveryFeeCents: number; totalCents: number; area: Area | null }

/** Soma o carrinho e aplica taxa e pedido mínimo do bairro. */
export function priceCart(store: PricingStore & { areas: Area[] }, items: CartSelection[], fulfillment: 'entrega' | 'retirada', areaId: string | null): Result<Totals> {
  if (items.length === 0) return fail('Seu carrinho está vazio.');
  if (items.length > MAX_LINES) return fail(`No máximo ${MAX_LINES} itens diferentes por pedido.`);
  const lines: PricedLine[] = [];
  for (const it of items) {
    const r = priceSelection(store, it);
    if (!r.ok) return r;
    lines.push(r.value);
  }
  const subtotal = lines.reduce((s, l) => s + l.lineCents, 0);
  let area: Area | null = null;
  if (fulfillment === 'entrega') {
    area = store.areas.find(a => a.id === areaId) ?? null;
    if (!area) return fail('Escolha o bairro de entrega.');
    if (subtotal < area.minOrderCents) return fail(`O pedido mínimo para ${area.name} é de ${formatCents(area.minOrderCents)}.`);
  }
  const fee = area?.feeCents ?? 0;
  return { ok: true, value: { lines, subtotalCents: subtotal, deliveryFeeCents: fee, totalCents: subtotal + fee, area } };
}
