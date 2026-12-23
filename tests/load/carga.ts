/**
 * Teste de carga: N lojas recebendo pedidos ao mesmo tempo, com clientes olhando o cardápio
 * e a equipe com o painel de pedidos aberto (aviso de pedido novo a cada 15 s).
 *
 * Uso (com o site rodando em produção local, `npm run build && npm start`):
 *   DATABASE_URL=... BASE_URL=http://localhost:3100 npx tsx tests/load/carga.ts
 * Variáveis: LOJAS (10), PEDIDOS_MIN_POR_LOJA (20), TELAS_POR_LOJA (3), SEGUNDOS (120).
 *
 * Não use contra o site de produção: cria lojas e pedidos de teste no banco apontado.
 */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { withPlatform, withTenant } from '@/server/db';
import { createSession } from '@/server/auth/service';
import * as ops from '@/server/stores/settings';
import * as menu from '@/server/menu/service';
import { fulfillmentSchema } from '@/lib/store-validation';
import { productSchema } from '@/lib/menu-validation';
import { newOwnerWithStore } from '../support/factory';

const BASE = process.env.BASE_URL ?? 'http://localhost:3100';
const LOJAS = Number(process.env.LOJAS ?? 10);
const PEDIDOS_MIN = Number(process.env.PEDIDOS_MIN_POR_LOJA ?? 20);
const TELAS = Number(process.env.TELAS_POR_LOJA ?? 3);
const SEGUNDOS = Number(process.env.SEGUNDOS ?? 120);
const VISITAS_POR_PEDIDO = 4; // gente que abre o cardápio e não pede

/** Id da ação de enviar pedido, tirado do build (é o que o navegador manda no cabeçalho Next-Action). */
function placeOrderActionId(): string {
  const m = JSON.parse(readFileSync('.next/server/server-reference-manifest.json', 'utf8'));
  for (const [id, v] of Object.entries<any>(m.node ?? {})) {
    if (v.exportedName === 'placeOrderAction') return id;
  }
  throw new Error('Ação placeOrderAction não achada no build. Rode npm run build antes.');
}

interface Shop { slug: string; burger: string; soda: string; areaId: string; cookie: string }

async function shop(i: number): Promise<Shop> {
  const s = await newOwnerWithStore(`carga${i}`);
  const who = { tenantId: s.tenantId, userId: s.userId };
  const ids = await withTenant(s.tenantId, async tx => {
    await ops.saveFulfillment(tx, s.storeId, who, fulfillmentSchema.parse({ delivery: 'on', pickup: 'on', cash: 'on', pix: 'on', pickupEta: '15',
      areas: JSON.stringify([{ name: 'Centro', fee: '5,00', minOrder: '', eta: 40, active: true }]) }));
    const [area] = await tx`SELECT id FROM delivery_areas WHERE store_id = ${s.storeId}`;
    const w = { ...who, canChangePrice: true };
    const lanches = await menu.saveCategory(tx, s.storeId, w, { name: 'Lanches', description: '', kind: 'normal', pizzaMaxFlavors: 2 });
    const bebidas = await menu.saveCategory(tx, s.storeId, w, { name: 'Bebidas', description: '', kind: 'normal', pizzaMaxFlavors: 2 });
    const mk = (cat: string, name: string, price: string) => menu.saveProduct(tx, s.storeId, w, productSchema.parse({ categoryId: cat, name, description: 'Pão, carne, queijo e salada', price, sizes: [], groupIds: [], available: 'on' }), null);
    const burger = await mk(lanches, 'X-Burguer', '20,00');
    for (let k = 0; k < 25; k++) await mk(lanches, `Lanche ${k}`, '18,00'); // cardápio de tamanho real
    const soda = await mk(bebidas, 'Refrigerante', '6,00');
    await tx`UPDATE stores SET is_published = true WHERE id = ${s.storeId}`;
    return { areaId: area.id as string, burger, soda };
  });
  const token = await withPlatform(tx => createSession(tx, s.userId, 'teste-de-carga'));
  return { slug: s.slug, ...ids, cookie: `__Host-sid=${token}` /* nome do cookie com o site em modo produção (npm start) */ };
}

const samples: Record<string, { ms: number[]; erros: number; exemplos: string[] }> = {};
function rec(kind: string, ms: number, ok: boolean, why = '') {
  const s = (samples[kind] ??= { ms: [], erros: 0, exemplos: [] });
  s.ms.push(ms);
  if (!ok) { s.erros++; if (s.exemplos.length < 3) s.exemplos.push(why.slice(0, 160)); }
}
async function timed(kind: string, fn: () => Promise<Response>, check?: (body: string) => boolean) {
  const t = performance.now();
  try {
    const r = await fn();
    const body = await r.text();
    const ok = r.ok && (!check || check(body));
    rec(kind, performance.now() - t, ok, `${r.status} ${body.slice(0, 120)}`);
  } catch (e) {
    rec(kind, performance.now() - t, false, String(e));
  }
}
const pct = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))] ?? 0; };
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
let ipSeq = 0;
const fakeIp = () => { ipSeq++; return `10.${(ipSeq >> 16) & 255}.${(ipSeq >> 8) & 255}.${ipSeq & 255}`; };

async function main() {
  console.log(`Montando ${LOJAS} lojas...`);
  const shops: Shop[] = [];
  for (let i = 0; i < LOJAS; i++) shops.push(await shop(i));
  const actionId = placeOrderActionId();
  const end = Date.now() + SEGUNDOS * 1000;
  console.log(`Carga por ${SEGUNDOS}s: ${LOJAS} lojas × ${PEDIDOS_MIN} pedidos/min, ${VISITAS_POR_PEDIDO} visitas por pedido, ${TELAS} telas do painel por loja.`);

  let phoneSeq = 0;
  const order = (s: Shop) => {
    const ip = fakeIp();
    phoneSeq++;
    const pickup = phoneSeq % 3 === 0;
    const payload = {
      idempotencyKey: randomUUID(), expectedTotalCents: 2600 + (pickup ? 0 : 500),
      items: [{ productId: s.burger, options: [], quantity: 1, notes: '' }, { productId: s.soda, options: [], quantity: 1, notes: '' }],
      name: 'Cliente Carga', phone: `119${String(10000000 + phoneSeq).slice(-8)}`, fulfillment: pickup ? 'retirada' : 'entrega', areaId: pickup ? null : s.areaId,
      street: 'Rua A', streetNumber: '10', payment: 'dinheiro', changeFor: '',
    };
    return timed('enviar pedido', () => fetch(`${BASE}/loja/${s.slug}/finalizar`, {
      method: 'POST', headers: { 'Next-Action': actionId, 'Content-Type': 'text/plain;charset=UTF-8', Accept: 'text/x-component', 'X-Forwarded-For': ip },
      body: JSON.stringify([s.slug, payload]),
    }), b => b.includes('"ok":true'));
  };

  const loops: Promise<void>[] = [];
  for (const s of shops) {
    // Clientes: pedidos espalhados no minuto, cada um com visitas ao cardápio antes.
    const gap = 60_000 / PEDIDOS_MIN;
    loops.push((async () => {
      await sleep(Math.random() * gap);
      const inflight: Promise<void>[] = [];
      while (Date.now() < end) {
        inflight.push((async () => {
          for (let v = 0; v < VISITAS_POR_PEDIDO; v++) await timed('abrir cardápio', () => fetch(`${BASE}/loja/${s.slug}`, { headers: { 'X-Forwarded-For': fakeIp() } }), b => b.includes('X-Burguer'));
          await order(s);
        })());
        await sleep(gap * (0.5 + Math.random()));
      }
      await Promise.all(inflight);
    })());
    // Equipe: painel aberto, aviso a cada 15 s e a lista atualizada.
    for (let t = 0; t < TELAS; t++) loops.push((async () => {
      await sleep(Math.random() * 15_000);
      while (Date.now() < end) {
        await timed('aviso do painel', () => fetch(`${BASE}/dashboard/pedidos/pulso`, { headers: { cookie: s.cookie } }), b => b.includes('chegadas'));
        await timed('lista de pedidos', () => fetch(`${BASE}/dashboard/pedidos`, { headers: { cookie: s.cookie, RSC: "1" } }), b => b.includes("Cliente Carga") || b.includes("Nenhum pedido"));
        await sleep(15_000);
      }
    })());
  }
  await Promise.all(loops);

  console.log('\nResultado:');
  let falhas = 0;
  for (const [k, s] of Object.entries(samples)) {
    falhas += s.erros;
    console.log(`  ${k.padEnd(18)} ${String(s.ms.length).padStart(5)} req · mediana ${pct(s.ms, 0.5).toFixed(0)} ms · p95 ${pct(s.ms, 0.95).toFixed(0)} ms · p99 ${pct(s.ms, 0.99).toFixed(0)} ms · máx ${Math.max(...s.ms).toFixed(0)} ms · erros ${s.erros}`);
    for (const e of s.exemplos) console.log(`      erro: ${e}`);
  }
  const pedidos = samples['enviar pedido'];
  console.log(`  pedidos por minuto: ${((pedidos?.ms.length ?? 0) / (SEGUNDOS / 60)).toFixed(0)}`);
  process.exit(falhas ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(1); });
