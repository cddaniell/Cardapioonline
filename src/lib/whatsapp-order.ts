import { formatCents, parseMoney } from './money';
import type { CartSelection, Totals } from './cart';

/**
 * Pedido anotado pela IA no WhatsApp (partes puras, testadas em tests/unit/whatsapp-pedido.test.ts).
 *
 * A IA só entende o que o cliente quer e devolve códigos curtos do cardápio (P3, P3.T2, P3.G1.2, B1).
 * Quem confere tudo e calcula os valores é o servidor, com o cardápio do banco (priceCart).
 * O resumo enviado ao cliente é montado aqui, nunca escrito pela IA. O pedido só é criado quando o
 * cliente responde SIM (ou toca no botão de confirmar) depois de ver o resumo.
 */

export const CONFIRM_BUTTONS = [
  { id: 'pedido_sim', title: '✅ Sim, confirmar' },
  { id: 'pedido_mudar', title: '✏️ Mudar pedido' },
] as const;
/** Resumo vale por 30 minutos; depois o cliente monta de novo (preço e loja aberta são conferidos outra vez). */
export const DRAFT_MINUTES = 30;
/** Localização enviada pelo WhatsApp (clipe → Localização). */
export const LOCATION_MARK = '📍';

interface Size { id: string; name: string; priceCents: number }
interface GroupItem { id: string; name: string; priceCents: number }
interface Group { id: string; name: string; min: number; max: number; items: GroupItem[] }
interface Product { id: string; name: string; description?: string; priceCents: number; available: boolean; sizes: Size[]; groups: Group[] }
interface Category { name: string; kind: 'normal' | 'pizza'; maxFlavors: number; products: Product[] }
export interface OrderStore {
  categories: Category[];
  areas: { id: string; name: string; feeCents: number; minOrderCents: number }[];
  delivery: boolean; pickup: boolean; deliveryMode: 'bairros' | 'mapa'; requireLocation: boolean;
  payments: { cash: boolean; card: boolean; pix: boolean };
}

/** Códigos curtos → ids do banco. A IA nunca vê os ids. */
export interface CatalogCodes {
  products: Map<string, { productId: string; sizes: Map<string, string>; options: Map<string, { groupId: string; itemId: string }> }>;
  areas: Map<string, string>;
}

export const MAX_CATALOG_PRODUCTS = 120;
const one = (s: string, max: number) => s.replace(/\s+/g, ' ').trim().slice(0, max);

/** Cardápio com códigos para a IA anotar pedidos. Só itens disponíveis. Igual para todos os clientes (fica em cache). */
export function orderCatalog(store: OrderStore): { text: string; codes: CatalogCodes } {
  const codes: CatalogCodes = { products: new Map(), areas: new Map() };
  const lines: string[] = [];
  let n = 0;
  for (const c of store.categories) {
    const avail = c.products.filter(p => p.available);
    if (!avail.length) continue;
    const pizza = c.kind === 'pizza' && c.maxFlavors > 1;
    lines.push(`# ${one(c.name, 60)}${pizza ? ` (pizza: até ${c.maxFlavors} sabores; outro sabor = código de outra pizza desta mesma categoria)` : ''}`);
    for (const p of avail) {
      if (n >= MAX_CATALOG_PRODUCTS) break;
      const code = `P${++n}`;
      const entry = { productId: p.id, sizes: new Map<string, string>(), options: new Map<string, { groupId: string; itemId: string }>() };
      const parts: string[] = [`${code} ${one(p.name, 70)}`];
      if (p.sizes.length) parts.push('tamanhos: ' + p.sizes.map((s, i) => { entry.sizes.set(`T${i + 1}`, s.id); return `T${i + 1} ${one(s.name, 25)} ${formatCents(s.priceCents)}`; }).join(' / '));
      else parts.push(formatCents(p.priceCents));
      p.groups.forEach((g, gi) => {
        const rule = g.min > 0 ? (g.min === g.max ? `escolha ${g.min} obrigatório` : `escolha de ${g.min} a ${g.max}`) : `opcional, até ${g.max}`;
        parts.push(`G${gi + 1} ${one(g.name, 30)} (${rule}): ` + g.items.map((it, ii) => {
          const k = `G${gi + 1}.${ii + 1}`; entry.options.set(k, { groupId: g.id, itemId: it.id });
          return `${k} ${one(it.name, 30)}${it.priceCents ? ` +${formatCents(it.priceCents)}` : ''}`;
        }).join(', '));
      });
      if (p.description) parts.push(`(${one(p.description, 80)})`);
      codes.products.set(code, entry);
      lines.push('- ' + parts.join(' | '));
    }
  }
  const area: string[] = [];
  if (store.delivery && store.deliveryMode === 'bairros') store.areas.forEach((a, i) => {
    codes.areas.set(`B${i + 1}`, a.id);
    area.push(`B${i + 1} ${one(a.name, 50)} (taxa ${formatCents(a.feeCents)}${a.minOrderCents ? `, mínimo ${formatCents(a.minOrderCents)}` : ''})`);
  });
  const how = [
    store.delivery ? (store.deliveryMode === 'mapa'
      ? 'Entrega: a taxa sai da localização. Peça ao cliente para mandar a localização pelo WhatsApp (clipe 📎 → Localização) além da rua e do número.'
      : `Entrega nos bairros: ${area.join('; ')}.${store.requireLocation ? ' A loja também pede a localização pelo WhatsApp (clipe 📎 → Localização).' : ''}`) : 'Não faz entrega.',
    store.pickup ? 'Retirada no local: sim.' : 'Retirada: não.',
    'Pagamento na entrega ou retirada: ' + [store.payments.cash && 'dinheiro', store.payments.card && 'cartão', store.payments.pix && 'pix'].filter(Boolean).join(', ') + '.',
  ];
  return { text: `Cardápio para anotar pedidos (use só estes códigos):\n${lines.join('\n')}\n\n${how.join('\n')}`, codes };
}

/** O que a IA devolve quando já tem tudo para o resumo. */
export interface AiOrderDraft {
  itens: { produto: string; tamanho?: string | null; sabores?: string[] | null; adicionais?: string[] | null; quantidade: number; observacao?: string | null }[];
  tipo: 'entrega' | 'retirada';
  bairro?: string | null; rua?: string | null; numero?: string | null; complemento?: string | null; referencia?: string | null;
  pagamento: 'dinheiro' | 'cartao' | 'pix';
  troco?: string | null;
  nome?: string | null;
}

type Fail = { ok: false; error: string };
const fail = (error: string): Fail => ({ ok: false, error });

export interface ResolvedDraft {
  items: CartSelection[];
  fulfillment: 'entrega' | 'retirada';
  areaId: string | null;
  street: string | null; streetNumber: string | null; complement: string | null; reference: string | null;
  payment: 'dinheiro' | 'cartao' | 'pix'; changeFor: number | null; name: string;
}

/** Troca os códigos pelos ids e confere o básico. Preço e regras do cardápio ficam com priceCart. */
export function resolveDraft(d: AiOrderDraft, codes: CatalogCodes, store: OrderStore, profileName: string | null): { ok: true; value: ResolvedDraft } | Fail {
  if (!d.itens.length) return fail('Ainda não entendi quais itens você quer.');
  const items: CartSelection[] = [];
  for (const it of d.itens) {
    const p = codes.products.get(it.produto?.trim());
    if (!p) return fail('Um dos itens não está no cardápio de hoje.');
    let sizeId: string | null = null;
    if (it.tamanho) { sizeId = p.sizes.get(it.tamanho.replace(/^P\d+\./, '').trim()) ?? null; if (!sizeId) return fail('Não encontrei esse tamanho no cardápio.'); }
    const flavors = (it.sabores ?? []).filter(Boolean);
    let flavorIds: string[] | undefined;
    if (flavors.length) {
      const ids = [p.productId];
      for (const f of flavors) { const fp = codes.products.get(f.trim()); if (!fp) return fail('Um dos sabores não está no cardápio de hoje.'); if (fp.productId !== p.productId) ids.push(fp.productId); }
      flavorIds = ids.length > 1 ? ids : undefined;
    }
    const options: CartSelection['options'] = [];
    for (const o of it.adicionais ?? []) {
      const op = p.options.get(o.replace(/^P\d+\./, '').trim());
      if (!op) return fail('Um dos adicionais não está disponível para esse item.');
      options.push(op);
    }
    const q = Math.trunc(Number(it.quantidade));
    items.push({ productId: p.productId, sizeId, ...(flavorIds ? { flavorIds } : {}), options, quantity: Number.isFinite(q) && q > 0 ? q : 1, notes: (it.observacao ?? '').trim().slice(0, 140) });
  }
  if (d.tipo === 'entrega' && !store.delivery) return fail('A loja não faz entrega. Pode ser retirada no local?');
  if (d.tipo === 'retirada' && !store.pickup) return fail('A loja não tem retirada. Pode ser entrega?');
  let areaId: string | null = null;
  const t = (v: string | null | undefined, max: number) => (v ?? '').trim().slice(0, max) || null;
  if (d.tipo === 'entrega') {
    if (store.deliveryMode === 'bairros') { areaId = codes.areas.get((d.bairro ?? '').trim()) ?? null; if (!areaId) return fail('Qual é o seu bairro?'); }
    if (!t(d.rua, 160)) return fail('Qual é a rua para entrega?');
    if (!t(d.numero, 20)) return fail('Qual é o número da casa (ou "sem número")?');
  }
  const okPay = { dinheiro: store.payments.cash, cartao: store.payments.card, pix: store.payments.pix }[d.pagamento];
  if (!okPay) return fail('Essa forma de pagamento a loja não aceita. Pode ser outra?');
  let changeFor: number | null = null;
  if (d.pagamento === 'dinheiro' && d.troco && d.troco.trim() && !/^(n[aã]o|sem)/i.test(d.troco.trim())) {
    changeFor = parseMoney(d.troco.replace(/[^\d,.]/g, '')); if (changeFor === null) return fail('Troco para quanto?');
  }
  const name = (d.nome ?? '').trim() || (profileName ?? '').trim();
  if (name.length < 2) return fail('Qual é o seu nome para o pedido?');
  return { ok: true, value: { items, fulfillment: d.tipo, areaId, street: d.tipo === 'entrega' ? t(d.rua, 160) : null, streetNumber: d.tipo === 'entrega' ? t(d.numero, 20) : null,
    complement: d.tipo === 'entrega' ? t(d.complemento, 80) : null, reference: d.tipo === 'entrega' ? t(d.referencia, 120) : null, payment: d.pagamento, changeFor, name: name.slice(0, 80) } };
}

const PAY = { dinheiro: '💵 Dinheiro', cartao: '💳 Cartão (na entrega/retirada)', pix: '📲 Pix (na entrega/retirada)' };

/** Resumo profissional e curto, numerado, com os valores do servidor. */
export function summaryText(t: Totals, r: ResolvedDraft, eta: number | null): string {
  const out: string[] = ['🧾 *Confira o seu pedido:*', ''];
  t.lines.forEach((l, i) => {
    const size = l.sizeName ? ` ${l.sizeName}` : '';
    out.push(`*${i + 1}.* ${l.quantity}x ${l.name}${size} — ${formatCents(l.lineCents)}`);
    for (const o of l.options) out.push(`    + ${o.optionName}`);
    if (l.notes) out.push(`    _Obs.: ${l.notes}_`);
  });
  out.push('');
  if (t.deliveryFeeCents || r.fulfillment === 'entrega') {
    out.push(`Subtotal: ${formatCents(t.subtotalCents)}`);
    out.push(`Entrega${t.area ? ` (${t.area.name})` : ''}: ${t.deliveryFeeCents ? formatCents(t.deliveryFeeCents) : 'grátis'}`);
  }
  out.push(`*Total: ${formatCents(t.totalCents)}*`, '');
  out.push(r.fulfillment === 'entrega'
    ? `🛵 Entrega: ${r.street}, ${r.streetNumber}${r.complement ? ` – ${r.complement}` : ''}${r.reference ? ` (${r.reference})` : ''}`
    : '🏪 Retirada no local');
  out.push(`${PAY[r.payment]}${r.payment === 'dinheiro' && r.changeFor ? ` – troco para ${formatCents(r.changeFor)}` : ''}`);
  out.push(`👤 ${r.name}`);
  if (eta) out.push(`⏱️ Cerca de ${eta} min depois que a loja confirmar`);
  out.push('', 'Este é o pedido que você deseja fazer?', 'Se estiver tudo certo, responda *SIM*. Para mudar algo, é só me dizer.');
  return out.join('\n');
}

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

/** "SIM" do cliente: só um sim claro e curto confirma (nunca uma frase com "não" ou com mudança). */
export function isYes(text: string): boolean {
  if (text.trim() === 'pedido_sim') return true;
  const t = norm(text);
  if (!t || t.length > 40) return false;
  if (/\b(nao|n|mas|muda|mudar|troca|trocar|tira|tirar|menos|mais|sem|errado|cancela)\b/.test(t)) return false;
  return /^(sim|s|ss|sim sim|isso|confirmo|confirmar|confirmado|pode confirmar|sim confirmo|sim pode|sim esta certo|sim ta certo|sim correto|esta certo|ta certo|certo|correto|ok sim|sim ok|pode mandar|sim pode mandar)( obrigad[oa])?$/.test(t);
}

/** Localização mandada pelo WhatsApp, guardada no histórico. */
export const locationBody = (lat: number, lng: number) => `${LOCATION_MARK} Localização enviada (${lat.toFixed(6)},${lng.toFixed(6)})`;
export function parseLocationBody(body: string): { lat: number; lng: number } | null {
  const m = /^📍 Localização enviada \((-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)\)$/.exec(body);
  if (!m) return null;
  const lat = Number(m[1]), lng = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}
