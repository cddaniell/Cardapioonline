/**
 * Simulação de carga e de comportamento: 15 lojas recebendo 1 pedido por minuto cada, a noite inteira,
 * de clientes que vão do mais tranquilo ao mais absurdo, com a equipe confirmando, preparando,
 * cancelando e vendendo no balcão. Usa as MESMAS funções do sistema (validação + gravação + painel).
 *
 * SÓ EM BANCO LOCAL DESCARTÁVEL. Recusa qualquer URL que não seja localhost.
 *   DATABASE_URL=postgres://app_owner:dev@localhost:5432/cardapio_sim \
 *   ROUNDS=1000 MINUTES=11 npx tsx --conditions react-server tests/sim/simulacao-noite.ts
 *
 * Uma "rodada" = um trecho da noite (MINUTES minutos simulados) com sorteios novos: preço muda no meio,
 * loja pausa, produto esgota, carrinho velho, toque duplo, spam, campos maliciosos etc.
 * Ao final de cada noite simulada e no fim de tudo, confere as regras que não podem quebrar e escreve
 * um relatório em JSON (SIM_REPORT) com contagens, erros inesperados, tempos e quebras de regra.
 */
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { withPlatform, withTenant, type Tx } from '@/server/db';
import { registerUser } from '@/server/auth/service';
import { createTenantWithStore } from '@/server/tenants/service';
import { setCourtesy } from '@/server/billing/subscription';
import { placeOrder } from '@/server/orders/checkout';
import { loadStorefrontWithIds } from '@/server/storefront/service';
import { changeStatus, cancelOrder, daySummary, pulse } from '@/server/orders/admin';
import * as pos from '@/server/pos/service';
import { counterSaleSchema } from '@/lib/pos-validation';
import { checkoutSchema } from '@/lib/order-validation';
import { priceCart, type CartSelection } from '@/lib/cart';
import { nextStatuses, type OrderStatus } from '@/lib/order-status';
import { AppError } from '@/server/errors';
import { manualMove } from '@/server/stock/service';
import { periodBounds, salesReport, SOLD } from '@/server/reports/service';
import { salesOverview } from '@/server/dashboard/overview';

process.env.APP_ENCRYPTION_KEY ??= 'chave-de-desenvolvimento-com-mais-de-32-caracteres';
const URL_ = process.env.DATABASE_URL ?? '';
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(URL_)) throw new Error('Simulação só roda em banco local (localhost).');

const STORES = Number(process.env.STORES ?? 15);
const ROUNDS = Number(process.env.ROUNDS ?? 1000);
const MINUTES = Number(process.env.MINUTES ?? 11);
const NIGHT_MIN = 12 * 60; // 18h às 6h
const REPORT = process.env.SIM_REPORT ?? 'sim-report.json';
const TZ = 'America/Sao_Paulo';

// Sorteio reprodutível (mesma semente = mesma simulação).
let seed = Number(process.env.SEED ?? 20261227);
const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];
const chance = (p: number) => rnd() < p;

// ---------------------------------------------------------------- relatório
const stats = {
  inicio: new Date().toISOString(), lojas: STORES, rodadas: ROUNDS, minutosPorRodada: MINUTES,
  tentativas: 0, aceitos: 0, recusadosEsperados: 0,
  porPersona: {} as Record<string, { tentativas: number; aceitos: number; recusados: number; inesperados: number }>,
  motivosRecusa: {} as Record<string, number>,
  inesperados: [] as { persona: string; erro: string; loja: number; minuto: number }[],
  quebrasDeRegra: [] as { regra: string; detalhe: string }[],
  equipe: { passos: 0, cancelados: 0, conflitosDetectados: 0, conflitosNaoDetectados: 0, balcao: 0, erros: [] as string[] },
  tempos: { pedidoMs: [] as number[], painelMs: [] as number[] },
  verificacoes: 0,
};
const bump = (persona: string, k: 'tentativas' | 'aceitos' | 'recusados' | 'inesperados') => {
  stats.porPersona[persona] ??= { tentativas: 0, aceitos: 0, recusados: 0, inesperados: 0 };
  stats.porPersona[persona][k]++;
};
const broke = (regra: string, detalhe: string) => { if (stats.quebrasDeRegra.length < 500) stats.quebrasDeRegra.push({ regra, detalhe }); console.log(`  ✗ ${regra}: ${detalhe}`); };

// ---------------------------------------------------------------- lojas
interface Shop {
  i: number; slug: string; tenantId: string; storeId: string; userId: string; areaId: string;
  snapshot: Awaited<ReturnType<typeof snap>>; snapAt: number; // cardápio que o cliente "tem aberto" (pode estar velho)
  open: { id: string; status: OrderStatus; fulfillment: 'entrega' | 'retirada'; since: number }[];
  paused: boolean; stockProduct: string | null;
}
async function snap(slug: string, now: Date) {
  const s = await withPlatform(tx => loadStorefrontWithIds(tx, slug, null, now));
  if (!s) throw new Error('vitrine sumiu: ' + slug);
  return s.store;
}

async function createShops(): Promise<Shop[]> {
  const shops: Shop[] = [];
  for (let i = 0; i < STORES; i++) {
    const tag = randomUUID().slice(0, 6);
    const r = await withPlatform(async tx => {
      const userId = await registerUser(tx, { fullName: `Dono Sim ${i}`, email: `sim-${i}-${tag}@exemplo.test`, phone: '11999990000', whatsapp: '11999990000', password: 'senha-forte-123' });
      await tx`UPDATE users SET email_verified_at = now() WHERE id = ${userId}`;
      const t = await createTenantWithStore(tx, userId, { name: `Loja Sim ${i}`, slug: `sim-${i}-${tag}`, segment: i % 3 === 0 ? 'Pizzaria' : 'Lanchonete', whatsapp: '11988887777' }, { starterMenu: true });
      await setCourtesy(tx, { userId }, t.tenantId, true);
      return { userId, ...t, slug: `sim-${i}-${tag}` };
    });
    const extra = await withTenant(r.tenantId, async tx => {
      for (let d = 0; d < 7; d++) await tx`INSERT INTO business_hours (tenant_id, store_id, weekday, opens_at, closes_at) VALUES (${r.tenantId}, ${r.storeId}, ${d}, '00:00', '23:59')`;
      await tx`UPDATE stores SET is_published = true WHERE id = ${r.storeId}`;
      const [a] = await tx`INSERT INTO delivery_areas (tenant_id, store_id, name, fee_cents, min_order_cents, eta_minutes) VALUES (${r.tenantId}, ${r.storeId}, 'Bairro Simulação', 700, 2000, 40) RETURNING id`;
      // Um produto com estoque contado (para testar esgotar no meio da noite).
      const [p] = await tx`SELECT id FROM products WHERE store_id = ${r.storeId} AND archived_at IS NULL ORDER BY name LIMIT 1`;
      if (p) await tx`UPDATE products SET stock_tracked = true, stock_qty = 40, stock_min = 5 WHERE id = ${p.id}`;
      return { areaId: a.id as string, stockProduct: (p?.id as string) ?? null };
    });
    const now = new Date();
    shops.push({ i, slug: r.slug, tenantId: r.tenantId, storeId: r.storeId, userId: r.userId, areaId: extra.areaId, stockProduct: extra.stockProduct,
      snapshot: await snap(r.slug, now), snapAt: 0, open: [], paused: false });
  }
  return shops;
}

// ---------------------------------------------------------------- clientes
/** Monta um carrinho válido com o cardápio que o cliente tem aberto. */
function cart(store: Shop['snapshot'], lines = 1 + Math.floor(rnd() * 3)): CartSelection[] {
  const products = store.categories.flatMap(c => c.products.filter(p => p.available).map(p => ({ p, c })));
  const out: CartSelection[] = [];
  for (let k = 0; k < lines && products.length; k++) {
    const { p, c } = pick(products);
    const size = p.sizes.length ? pick(p.sizes) : null;
    const options = p.groups.flatMap(g => {
      const n = Math.min(g.max, Math.max(g.min, chance(0.3) ? 1 : 0), g.items.length);
      return g.items.slice(0, n).map(it => ({ groupId: g.id, itemId: it.id }));
    });
    let flavorIds: string[] | undefined;
    if (c.kind === 'pizza' && c.maxFlavors > 1 && chance(0.4)) {
      const other = c.products.find(o => o.id !== p.id && o.available && (!size || o.sizes.some(s => s.name === size.name)));
      if (other) flavorIds = [p.id, other.id];
    }
    out.push({ productId: p.id, sizeId: size?.id ?? null, flavorIds, options, quantity: 1 + Math.floor(rnd() * 3), notes: chance(0.2) ? 'sem cebola' : '' });
  }
  return out;
}
let phoneSeq = 0;
const phone = () => `119${String(10_000_000 + (phoneSeq++ % 89_999_999)).padStart(8, '0')}`;

type Raw = Record<string, unknown>;
interface Persona { name: string; expect: 'aceita' | 'recusa' | 'qualquer'; build: (s: Shop, other: Shop) => Raw[] | Raw }

function base(s: Shop, items = cart(s.snapshot), fulfillment: 'entrega' | 'retirada' = chance(0.5) ? 'entrega' : 'retirada'): Raw {
  const priced = priceCart(s.snapshot, items, fulfillment, fulfillment === 'entrega' ? s.areaId : null);
  const total = priced.ok ? priced.value.totalCents : 0;
  return {
    idempotencyKey: randomUUID(), expectedTotalCents: total, items, name: pick(['Ana', 'João Pedro', 'Maria Clara', 'Zé', 'Dona Cida', 'Kauã']), phone: phone(),
    fulfillment, areaId: fulfillment === 'entrega' ? s.areaId : null, street: fulfillment === 'entrega' ? 'Rua das Flores' : '', streetNumber: fulfillment === 'entrega' ? String(1 + Math.floor(rnd() * 999)) : '',
    payment: pick(['dinheiro', 'cartao', 'pix'] as const), changeFor: '', notes: '',
  };
}

const PERSONAS: Persona[] = [
  { name: 'tranquilo-retirada', expect: 'aceita', build: s => ({ ...base(s, undefined, 'retirada'), payment: 'cartao' }) },
  { name: 'tranquilo-entrega', expect: 'aceita', build: s => base(s, undefined, 'entrega') },
  { name: 'troco-certo', expect: 'aceita', build: s => { const b = base(s, undefined, 'retirada'); return { ...b, payment: 'dinheiro', changeFor: String(Math.ceil((b.expectedTotalCents as number) / 100 / 50) * 50 + 50) }; } },
  { name: 'pedido-grande-50-itens', expect: 'qualquer', build: s => base(s, cart(s.snapshot, 50), 'retirada') },
  { name: 'emoji-e-acento', expect: 'aceita', build: s => ({ ...base(s, undefined, 'retirada'), name: 'Joãozinho 🍕 Ñandú', notes: 'Capricha 😋 — “sem” cebola' }) },
  { name: 'toque-duplo', expect: 'aceita', build: s => { const b = base(s); return [b, { ...b }]; } },
  // ---- absurdos
  { name: 'troco-menor-que-total', expect: 'recusa', build: s => ({ ...base(s, undefined, 'retirada'), payment: 'dinheiro', changeFor: '1,00' }) },
  { name: 'preco-adulterado', expect: 'recusa', build: s => { const b = base(s); return { ...b, expectedTotalCents: Math.max(0, (b.expectedTotalCents as number) - 1000) }; } },
  { name: 'total-zero', expect: 'recusa', build: s => ({ ...base(s), expectedTotalCents: 0 }) },
  { name: 'produto-de-outra-loja', expect: 'recusa', build: (s, o) => base(s, cart(o.snapshot, 1)) },
  { name: 'mesma-chave-outro-conteudo', expect: 'recusa', build: s => { const b = base(s, undefined, 'retirada'); const c = base(s, undefined, 'retirada'); return [b, { ...c, idempotencyKey: b.idempotencyKey, notes: 'trocado' }]; } },
  { name: 'quantidade-absurda', expect: 'recusa', build: s => { const b = base(s, undefined, 'retirada'); (b.items as CartSelection[])[0].quantity = pick([0, -3, 51, 9999, 2.5]); return b; } },
  { name: 'carrinho-vazio', expect: 'recusa', build: s => ({ ...base(s), items: [] }) },
  { name: 'injecao-sql-xss', expect: 'aceita', build: s => ({ ...base(s, undefined, 'retirada'), name: "Robert'); DROP TABLE orders;--", notes: '<script>alert(1)</script><img src=x onerror=alert(1)>' }) },
  { name: 'texto-gigante', expect: 'recusa', build: s => ({ ...base(s, undefined, 'retirada'), notes: 'x'.repeat(5000) }) },
  { name: 'telefone-invalido', expect: 'recusa', build: s => ({ ...base(s), phone: pick(['abc', '1', '00000000000000000', '']) }) },
  { name: 'entrega-sem-endereco', expect: 'recusa', build: s => ({ ...base(s, undefined, 'entrega'), street: '', streetNumber: '' }) },
  { name: 'bairro-de-outra-loja', expect: 'recusa', build: (s, o) => { const b = base(s, undefined, 'entrega'); return { ...b, areaId: o.areaId }; } },
  { name: 'pix-online-sem-pix-configurado', expect: 'recusa', build: s => ({ ...base(s), payment: 'pix', pixOnline: true, cpf: '52998224725' }) },
  { name: 'cupom-inexistente', expect: 'recusa', build: s => ({ ...base(s), coupon: 'NAOEXISTE10' }) },
  { name: 'id-falso', expect: 'recusa', build: s => { const b = base(s); (b.items as CartSelection[])[0].productId = randomUUID(); return b; } },
  { name: 'adicional-de-outro-produto', expect: 'recusa', build: s => { const b = base(s, undefined, 'retirada'); (b.items as CartSelection[])[0].options = [{ groupId: randomUUID(), itemId: randomUUID() }]; return b; } },
  { name: 'spam-mesmo-telefone', expect: 'qualquer', build: s => { const tel = phone(); return Array.from({ length: 7 }, () => ({ ...base(s, undefined, 'retirada'), phone: tel })); } },
  { name: 'campos-extras-maliciosos', expect: 'aceita', build: s => ({ ...base(s, undefined, 'retirada'), status: 'concluido', totalCents: 1, storeId: randomUUID(), tenantId: randomUUID(), is_test: true }) },
];
// Pesos: a maioria é cliente normal; absurdos aparecem sempre, mas menos.
const WEIGHTS = PERSONAS.map(p => p.name.startsWith('tranquilo') ? 18 : p.expect === 'aceita' || p.name === 'pedido-grande-50-itens' ? 4 : 1.2);
const totalW = WEIGHTS.reduce((a, b) => a + b, 0);
function pickPersona() { let r = rnd() * totalW; for (const [i, w] of WEIGHTS.entries()) { r -= w; if (r <= 0) return PERSONAS[i]; } return PERSONAS[0]; }

async function submit(s: Shop, raw: Raw, simNow: Date) {
  const parsed = checkoutSchema.safeParse(raw);
  if (!parsed.success) throw new AppError('invalido', 'validação: ' + parsed.error.issues[0]?.path.join('.'));
  const ip = `10.${s.i}.${Math.floor(rnd() * 255)}.${Math.floor(rnd() * 255)}`;
  const t0 = performance.now();
  const r = await withPlatform(tx => placeOrder(tx, s.slug, parsed.data, { ip, now: simNow }));
  stats.tempos.pedidoMs.push(performance.now() - t0);
  return r;
}

async function customer(s: Shop, other: Shop, simNow: Date, minute: number) {
  const persona = s.paused ? { name: 'loja-pausada', expect: 'recusa' as const, build: (x: Shop) => base(x) } : pickPersona();
  const raws = [persona.build(s, other)].flat();
  const results: string[] = [];
  const created = new Set<string>();
  for (const raw of raws) {
    stats.tentativas++; bump(persona.name, 'tentativas');
    try {
      const r = await submit(s, raw, simNow);
      results.push('ok');
      if (r.created) {
        created.add(r.orderId);
        await withPlatform(async tx => {
          await tx`UPDATE orders SET created_at = ${simNow} WHERE id = ${r.orderId}`;
          await tx`UPDATE order_status_history SET created_at = ${simNow} WHERE order_id = ${r.orderId}`;
        });
        const fulfillment = (raw.fulfillment as 'entrega' | 'retirada');
        s.open.push({ id: r.orderId, status: 'novo', fulfillment, since: minute });
      }
    } catch (e) {
      const msg = e instanceof AppError ? `${e.code}: ${e.message}` : String((e as Error)?.message ?? e);
      results.push(e instanceof AppError ? 'recusa' : 'erro');
      if (!(e instanceof AppError)) {
        bump(persona.name, 'inesperados');
        if (stats.inesperados.length < 300) stats.inesperados.push({ persona: persona.name, erro: msg.slice(0, 300), loja: s.i, minuto: minute });
      } else stats.motivosRecusa[msg.replace(/\d+/g, 'N').slice(0, 120)] = (stats.motivosRecusa[msg.replace(/\d+/g, 'N').slice(0, 120)] ?? 0) + 1;
    }
  }
  const okCount = results.filter(r => r === 'ok').length;
  if (okCount) { stats.aceitos += created.size; bump(persona.name, 'aceitos'); }
  if (results.includes('recusa')) { stats.recusadosEsperados += results.filter(r => r === 'recusa').length; bump(persona.name, 'recusados'); }

  // Regras por persona
  if (persona.expect === 'recusa' && persona.name !== 'mesma-chave-outro-conteudo' && created.size > 0)
    broke('absurdo aceito', `${persona.name} na loja ${s.i} criou pedido`);
  if (persona.name === 'mesma-chave-outro-conteudo' && created.size > 1) broke('chave repetida duplicou', `loja ${s.i}`);
  // Só é quebra se o 1º envio foi gravado (se ele foi recusado, a chave nunca foi usada e o 2º pode entrar).
  if (persona.name === 'mesma-chave-outro-conteudo' && results[0] === 'ok' && results[1] !== 'recusa') broke('chave repetida com outro conteúdo aceita', `loja ${s.i}: ${results.join(',')}`);
  if (persona.name === 'toque-duplo' && created.size > 1) broke('toque duplo duplicou o pedido', `loja ${s.i}`);
  if (persona.name === 'spam-mesmo-telefone' && created.size > 5) broke('spam passou do limite por telefone', `loja ${s.i}: ${created.size} pedidos`);
  if (persona.name === 'campos-extras-maliciosos' && created.size) {
    const [o] = await withPlatform(tx => tx`SELECT status, is_test, store_id, total_cents FROM orders WHERE id = ${[...created][0]}`);
    if (o.status !== 'novo' || o.is_test || o.store_id !== s.storeId || o.total_cents <= 1) broke('campo extra do navegador foi aceito', JSON.stringify(o));
  }
}

// ---------------------------------------------------------------- equipe
async function staff(s: Shop, minute: number, simNow: Date) {
  const actor = { tenantId: s.tenantId, userId: s.userId, ip: null };
  const keep: Shop['open'] = [];
  for (const o of s.open) {
    const age = minute - o.since;
    if (age < 2 + Math.floor(rnd() * 5)) { keep.push(o); continue; }
    try {
      if (chance(0.03) && o.status !== 'concluido') {
        await withTenant(s.tenantId, tx => cancelOrder(tx, s.storeId, actor, o.id, o.status, 'Acabou o ingrediente'));
        stats.equipe.cancelados++;
        continue;
      }
      // 1% das vezes: segunda tela desatualizada tenta mexer no mesmo pedido.
      if (chance(0.01) && o.status !== 'novo') {
        try {
          await withTenant(s.tenantId, tx => changeStatus(tx, s.storeId, actor, o.id, 'novo', 'confirmado'));
          stats.equipe.conflitosNaoDetectados++; broke('tela desatualizada mudou pedido', `loja ${s.i}`);
        } catch (e) { if (e instanceof AppError) stats.equipe.conflitosDetectados++; else throw e; }
      }
      const next = nextStatuses(o.status, o.fulfillment).find(x => x !== 'cancelado');
      if (!next) continue;
      await withTenant(s.tenantId, tx => changeStatus(tx, s.storeId, actor, o.id, o.status, next));
      stats.equipe.passos++;
      o.status = next; o.since = minute;
      if (next !== 'concluido') keep.push(o);
    } catch (e) {
      if (stats.equipe.erros.length < 100) stats.equipe.erros.push(`${(e as Error).message} (loja ${s.i}, ${o.status})`);
      keep.push(o);
    }
  }
  s.open = keep;
  // Balcão: uma venda a cada ~30 min.
  if (chance(1 / 30)) {
    try {
      const items = cart(s.snapshot, 1).map(c => ({ ...c, options: c.options, quantity: c.quantity }));
      const priced = priceCart(s.snapshot, items, 'retirada', null);
      if (priced.ok) {
        const r = await withTenant(s.tenantId, tx => pos.createCounterSale(tx, s.storeId, { tenantId: s.tenantId, userId: s.userId }, counterSaleSchema.parse({
          idempotencyKey: randomUUID(), expectedTotalCents: priced.value.totalCents, items, customerName: '', phone: '', payment: 'dinheiro', changeFor: '', notes: '', sendToKitchen: false,
        })));
        await withPlatform(tx => tx`UPDATE orders SET created_at = ${simNow} WHERE id = ${r.orderId}`);
        stats.equipe.balcao++;
      }
    } catch (e) { if (!(e instanceof AppError) && stats.equipe.erros.length < 100) stats.equipe.erros.push('balcão: ' + (e as Error).message); }
  }
}

// ---------------------------------------------------------------- eventos da noite
async function chaos(s: Shop, minute: number, simNow: Date) {
  // Muda um preço (carrinhos abertos ficam velhos até o cliente recarregar).
  if (chance(0.004)) await withTenant(s.tenantId, tx => tx`UPDATE products SET price_cents = price_cents + 100 WHERE id = (SELECT id FROM products WHERE store_id = ${s.storeId} AND archived_at IS NULL AND price_cents > 0 ORDER BY random() LIMIT 1)`);
  // Pausa/despausa.
  if (!s.paused && chance(0.003)) { s.paused = true; await withTenant(s.tenantId, tx => tx`UPDATE stores SET orders_paused = true, paused_until = NULL WHERE id = ${s.storeId}`); }
  else if (s.paused && chance(0.1)) { s.paused = false; await withTenant(s.tenantId, tx => tx`UPDATE stores SET orders_paused = false WHERE id = ${s.storeId}`); }
  // Repõe estoque às vezes.
  if (s.stockProduct && chance(0.01)) { const pid = s.stockProduct; await withTenant(s.tenantId, tx => manualMove(tx, { tenantId: s.tenantId, userId: s.userId }, s.storeId, pid, 'entrada', 20, 'Reposição da simulação')); }
  // O cliente recarrega o cardápio de tempos em tempos (senão o carrinho fica velho).
  if (minute - s.snapAt > 15 || chance(0.2)) { s.snapshot = await snap(s.slug, simNow); s.snapAt = minute; }
}

// ---------------------------------------------------------------- regras que não podem quebrar
async function verify(shops: Shop[], label: string) {
  stats.verificacoes++;
  const now = new Date();
  for (const s of shops) {
    const t0 = performance.now();
    await withTenant(s.tenantId, async tx => {
      // Numeração sem buraco nem repetido.
      const [n] = await tx`SELECT count(*)::int AS c, count(DISTINCT number)::int AS d, coalesce(max(number), 0)::int AS m FROM orders WHERE store_id = ${s.storeId}`;
      if (n.c !== n.d || n.m !== n.c) broke('numeração de pedidos', `loja ${s.i}: ${n.c} pedidos, ${n.d} números distintos, maior ${n.m} (${label})`);
      // Conta fecha: soma das linhas = subtotal; total = subtotal + taxa − desconto + acréscimo.
      const bad = await tx`
        SELECT o.number, o.subtotal_cents, o.total_cents, o.delivery_fee_cents, o.discount_cents, coalesce(o.surcharge_cents, 0) AS sur,
               (SELECT coalesce(sum(line_total_cents), 0) FROM order_items i WHERE i.order_id = o.id AND i.store_id = o.store_id)::int AS lines
        FROM orders o WHERE o.store_id = ${s.storeId}`;
      for (const o of bad) {
        if (o.lines !== o.subtotal_cents) broke('subtotal diferente da soma dos itens', `loja ${s.i} #${o.number}: ${o.lines} vs ${o.subtotal_cents}`);
        if (o.total_cents !== o.subtotal_cents + o.delivery_fee_cents - o.discount_cents + Number(o.sur)) broke('total não fecha', `loja ${s.i} #${o.number}`);
        if (o.total_cents < 0) broke('total negativo', `loja ${s.i} #${o.number}`);
      }
      // Status atual = último registro do histórico.
      const [h] = await tx`
        SELECT count(*)::int AS c FROM orders o WHERE o.store_id = ${s.storeId} AND o.status <> (
          SELECT h.to_status FROM order_status_history h WHERE h.order_id = o.id AND h.store_id = o.store_id ORDER BY h.created_at DESC, h.id DESC LIMIT 1)`;
      if (h.c) broke('status diferente do histórico', `loja ${s.i}: ${h.c} pedidos (${label})`);
      // Estoque nunca negativo e esgotado coerente.
      const [st] = await tx`SELECT count(*) FILTER (WHERE stock_qty < 0)::int AS neg, count(*) FILTER (WHERE stock_tracked AND stock_qty > 0 AND sold_out_by_stock)::int AS fake FROM products WHERE store_id = ${s.storeId}`;
      if (st.neg) broke('estoque negativo', `loja ${s.i}`);
      if (st.fake) broke('produto marcado esgotado com estoque', `loja ${s.i}`);
      // Visão geral = Relatórios = conta direta no banco.
      const ov = await salesOverview(tx, s.storeId, TZ, '30d', now);
      const { start, end } = periodBounds('30d', now, TZ);
      const rep = await salesReport(tx, s.storeId, TZ, start, end);
      const [raw] = await tx`SELECT count(*)::int AS c, coalesce(sum(total_cents), 0)::bigint AS v FROM orders o WHERE o.store_id = ${s.storeId} AND ${tx.unsafe(SOLD('o'))} AND o.created_at >= ${start} AND o.created_at < ${now}`;
      if (ov.current.orders !== rep.orders || ov.current.revenueCents !== rep.revenueCents) broke('visão geral ≠ relatórios', `loja ${s.i}: ${ov.current.revenueCents} vs ${rep.revenueCents}`);
      if (ov.current.revenueCents !== Number(raw.v) || ov.current.orders !== raw.c) broke('visão geral ≠ banco', `loja ${s.i}`);
      if (ov.series.reduce((a, p) => a + p.revenueCents, 0) !== ov.current.revenueCents) broke('gráfico ≠ total', `loja ${s.i}`);
      // Resumo do dia da tela de pedidos x regra dos relatórios (comanda aberta).
      const ds = await daySummary(tx, s.storeId, TZ, now);
      const hoje = periodBounds('hoje', now, TZ);
      const repHoje = await salesReport(tx, s.storeId, TZ, hoje.start, hoje.end);
      if (ds.totalCents !== repHoje.revenueCents) broke('resumo do dia (Pedidos) ≠ relatórios', `loja ${s.i}: ${ds.totalCents} vs ${repHoje.revenueCents}`);
      await pulse(tx, s.storeId, now);
      // Isolamento: esta loja não enxerga NADA das outras.
      const others = shops.filter(o => o !== s).map(o => o.storeId);
      const [leak] = await tx`SELECT count(*)::int AS c FROM orders WHERE store_id = ANY(${others})`;
      if (leak.c) broke('VAZAMENTO ENTRE LOJAS', `loja ${s.i} vê ${leak.c} pedidos de outras`);
      const [leak2] = await tx`SELECT count(*)::int AS c FROM orders WHERE tenant_id <> ${s.tenantId}`;
      if (leak2.c) broke('VAZAMENTO ENTRE LOJAS', `loja ${s.i} (por tenant)`);
    });
    stats.tempos.painelMs.push(performance.now() - t0);
  }
  // Itens sempre da mesma loja do pedido.
  const [cross] = await withPlatform(tx => tx`SELECT count(*)::int AS c FROM order_items i JOIN orders o ON o.id = i.order_id WHERE i.store_id <> o.store_id OR i.tenant_id <> o.tenant_id`);
  if (cross.c) broke('item ligado a outra loja', `${cross.c} itens`);
  console.log(`  verificação ${label}: ${stats.quebrasDeRegra.length} quebra(s) acumulada(s)`);
}

const pct = (a: number[], p: number) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return Math.round(s[Math.min(s.length - 1, Math.floor(s.length * p))] * 10) / 10; };

async function main() {
  console.log(`Criando ${STORES} lojas...`);
  const shops = await createShops();
  // Relógio simulado: começa às 18h de 29 dias atrás e anda minuto a minuto, só no horário da noite.
  const start = periodBounds('30d', new Date(), TZ).start.getTime() + 18 * 3_600_000;
  let minute = 0;
  const totalMin = ROUNDS * MINUTES;
  const t0 = Date.now();
  for (let round = 1; round <= ROUNDS; round++) {
    for (let m = 0; m < MINUTES; m++, minute++) {
      const night = Math.floor(minute / NIGHT_MIN), inNight = minute % NIGHT_MIN;
      const simNow = new Date(Math.min(start + night * 86_400_000 + inNight * 60_000, Date.now() - 60_000));
      // As 15 lojas recebem o pedido do minuto ao mesmo tempo (concorrência real no banco).
      await Promise.all(shops.map(async (s, k) => {
        await chaos(s, minute, simNow);
        await customer(s, shops[(k + 1) % shops.length], simNow, minute);
        await staff(s, minute, simNow);
      }));
      if (minute % NIGHT_MIN === NIGHT_MIN - 1) await verify(shops, `fim da noite ${night + 1}`);
    }
    if (round % 50 === 0) {
      const el = (Date.now() - t0) / 1000;
      console.log(`rodada ${round}/${ROUNDS} · ${minute}/${totalMin} min simulados · ${stats.aceitos} pedidos · ${stats.inesperados.length} erros inesperados · ${el.toFixed(0)}s`);
      writeOut();
    }
  }
  await verify(shops, 'final');
  writeOut();
  console.log(JSON.stringify({ tentativas: stats.tentativas, aceitos: stats.aceitos, inesperados: stats.inesperados.length, quebras: stats.quebrasDeRegra.length }));
  process.exit(0);
}
function writeOut() {
  writeFileSync(REPORT, JSON.stringify({ ...stats, tempos: {
    pedido: { n: stats.tempos.pedidoMs.length, p50: pct(stats.tempos.pedidoMs, 0.5), p95: pct(stats.tempos.pedidoMs, 0.95), p99: pct(stats.tempos.pedidoMs, 0.99), max: pct(stats.tempos.pedidoMs, 1) },
    painel: { n: stats.tempos.painelMs.length, p50: pct(stats.tempos.painelMs, 0.5), p95: pct(stats.tempos.painelMs, 0.95), max: pct(stats.tempos.painelMs, 1) },
  }, fim: new Date().toISOString() }, null, 2));
}
main().catch(e => { console.error(e); writeOut(); process.exit(1); });
