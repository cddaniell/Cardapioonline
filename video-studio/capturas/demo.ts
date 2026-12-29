/**
 * Loja FICTÍCIA para as capturas do estúdio. Só roda em banco local cujo nome contém "video".
 * Nenhum dado é real: nomes, telefones, endereços e valores são inventados.
 * DEMO_LOJA=loupizza usa a marca e o cardápio públicos da Lou Pizza (a pedido do dono do NextMenu); clientes, pedidos e valores continuam inventados.
 */
import { readFileSync } from 'node:fs';
import postgres from 'postgres';
import sharp from 'sharp';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { LOJAS, type Loja } from './lojas/lojas';
import { TERMS_VERSION } from '../../src/lib/legal';
import { hashPassword } from '../../src/server/auth/password';

const url = process.env.DATABASE_URL ?? '';
if (!/^postgres:\/\/[^@]*@(localhost|127\.0\.0\.1):\d+\/\w*video\w*$/.test(url)) { console.error('Use um banco local com "video" no nome.'); process.exit(1); }
const sql = postgres(url, { max: 1, onnotice: () => {} });
const IMG = join(import.meta.dirname, '../../public/img/ilustracoes');
const LOU = process.env.DEMO_LOJA === 'loupizza', LOJA_IMG = (n: string) => readFileSync(join(import.meta.dirname, 'lojas/loupizza', n));
const X = LOJAS[process.env.DEMO_LOJA ?? ''];
if (process.env.DEMO_LOJA && !LOU && !X) { console.error(`Loja desconhecida. Use loupizza, ${Object.keys(LOJAS).join(', ')}.`); process.exit(1); }
export const DEMO = { email: 'demo@exemplo.test', senha: 'demo-senha-123', ...(X ? { slug: X.slug, nome: X.nome } : LOU ? { slug: 'loupizza', nome: 'Lou Pizza' } : { slug: 'burger-modelo', nome: 'Burger Modelo' }) };
const BAIRRO = LOU ? 'Taquaralto' : 'Centro', TAXA = LOU ? 500 : 600;

// Sorteio com semente fixa: as capturas saem iguais toda vez.
let s = 7; const rnd = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];

/** Ilustração do projeto sobre fundo quente, no tamanho de foto de produto. */
async function foto(arquivo: string, de: string, para: string) {
  const fundo = Buffer.from(`<svg width="1000" height="1000"><defs><radialGradient id="g" cx="50%" cy="42%" r="75%"><stop offset="0" stop-color="${de}"/><stop offset="1" stop-color="${para}"/></radialGradient></defs><rect width="1000" height="1000" fill="url(#g)"/><ellipse cx="500" cy="850" rx="330" ry="42" fill="#000" opacity=".28"/></svg>`);
  const item = await sharp(join(IMG, arquivo)).resize(760, 760, { fit: 'inside' }).toBuffer();
  return sharp(fundo).composite([{ input: item, gravity: 'centre' }]).png().toBuffer();
}

/** Banner da loja fictícia: frase à esquerda e a comida à direita, como um lojista faria. */
async function capa({ capa: c, ilu }: Loja) {
  const base = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="600" font-family="Inter Display, Inter" font-weight="800"><defs><radialGradient id="g" cx="78%" cy="45%" r="80%"><stop offset="0" stop-color="${c.fundo[0]}"/><stop offset="1" stop-color="${c.fundo[1]}"/></radialGradient></defs>
    <rect width="1600" height="600" fill="url(#g)"/><circle cx="1255" cy="300" r="285" fill="${c.realce}" opacity=".22"/><rect x="90" y="75" width="${60 + c.selo.length * 19}" height="56" rx="28" fill="${c.realce}"/><text x="120" y="114" font-size="32" fill="#1a1208">${c.selo}</text>
    <text x="86" y="238" font-size="96" letter-spacing="-3" fill="#fff">${c.linhas[0]}</text><text x="86" y="336" font-size="96" letter-spacing="-3" fill="${c.realce}">${c.linhas[1]}</text></svg>`);
  return sharp(base).composite([{ input: await sharp(join(IMG, `${ilu}.webp`)).resize(560, 540, { fit: 'inside' }).toBuffer(), left: 975, top: ilu === 'marmita' || ilu === 'sobremesa' ? 90 : 30 }]).png().toBuffer();
}

await sql.begin(async tx => {
  await tx`SELECT set_config('app.scope', 'platform', true)`;
  if ((await tx`SELECT 1 FROM stores WHERE slug = ${DEMO.slug}`).length) { console.log('Loja de demonstração já existe.'); return; }
  const [u] = await tx`INSERT INTO users (full_name, email, phone, whatsapp, password_hash, email_verified_at, terms_accepted_at, terms_version)
    VALUES ('Dono Demonstração', ${DEMO.email}, '63900000000', '63900000000', ${await hashPassword(DEMO.senha)}, now(), now(), ${TERMS_VERSION}) RETURNING id`;
  const [t] = await tx`INSERT INTO tenants (name, created_by) VALUES (${DEMO.nome}, ${u.id}) RETURNING id`;
  const [st] = await tx`INSERT INTO stores (tenant_id, slug, name, segment, description, whatsapp, street, number, district, city, state, is_published, timezone, tables_enabled)
    VALUES (${t.id}, ${DEMO.slug}, ${DEMO.nome}, ${X ? X.segmento : LOU ? 'Pizzaria' : 'Hamburgueria'}, ${X ? X.descricao : LOU ? 'Pizzas tradicionais e especiais, esfihas abertas, sucos naturais e cremes.' : 'Hambúrguer na brasa, batata crocante e entrega rápida.'}, '63900000000', 'Rua Exemplo', '100', ${BAIRRO}, 'Palmas', 'TO', true, 'America/Araguaina', true) RETURNING id`;
  const T = t.id as string, S = st.id as string, U = u.id as string;
  await tx`INSERT INTO tenant_memberships (tenant_id, user_id, role_id) SELECT ${T}, ${U}, id FROM roles WHERE tenant_id IS NULL AND key = 'proprietario'`;
  await tx`INSERT INTO subscriptions (tenant_id, plan_id, status) SELECT ${T}, id, 'cortesia' FROM plans WHERE code = 'completo'`;
  for (let d = 0; d < 7; d++) await tx`INSERT INTO business_hours (tenant_id, store_id, weekday, opens_at, closes_at) VALUES (${T}, ${S}, ${d}, '00:00', '23:59')`;

  const guardar = async (png: Buffer, g = [1200, 1200], p = [400, 400]) => {
    const id = randomUUID(), kl = `t/${T}/${id}-g.webp`, ks = `t/${T}/${id}-p.webp`;
    const large = await sharp(png).resize(g[0], g[1], { fit: 'cover' }).webp({ quality: 88 }).toBuffer(), small = await sharp(png).resize(p[0], p[1], { fit: 'cover' }).webp({ quality: 88 }).toBuffer();
    await tx`INSERT INTO media_blobs (key, tenant_id, store_id, content_type, data) VALUES (${kl}, ${T}, ${S}, 'image/webp', ${large}), (${ks}, ${T}, ${S}, 'image/webp', ${small})`;
    await tx`INSERT INTO media_files (id, tenant_id, store_id, storage, key_large, key_small, width, height, bytes, created_by) VALUES (${id}, ${T}, ${S}, 'db', ${kl}, ${ks}, ${g[0]}, ${g[1]}, ${large.length + small.length}, ${U})`;
    return id;
  };
  const f = {
    burger: await guardar(await foto('hamburguer.webp', '#ff8a3d', '#8a2f06')), escuro: await guardar(await foto('hamburguer.webp', '#5a4636', '#17110d')),
    ambar: await guardar(await foto('hamburguer.webp', '#ffc067', '#b3500d')), bebida: await guardar(await foto('bebida.webp', '#ffd58a', '#c4681a')),
    doce: await guardar(await foto('sobremesa.webp', '#f7c9a0', '#8d4a2a')),
    pizza: await guardar(await foto('pizza.webp', '#ff8a3d', '#8a2f06')), pizza2: await guardar(await foto('pizza.webp', '#5a4636', '#17110d')), pizza3: await guardar(await foto('pizza.webp', '#ffc067', '#b3500d')),
  };
  const logo = await guardar(LOU ? LOJA_IMG('logo.webp') : X ? await foto(`${X.ilu}.webp`, ...X.capa.fundo) : await foto('hamburguer.webp', '#2b2b2b', '#101010'), [512, 512], [192, 192]);
  if (LOU) await tx`UPDATE stores SET cover_image_id = ${await guardar(LOJA_IMG('capa.webp'), [1600, 600], [800, 300])}, pay_pix = false WHERE id = ${S}`;
  if (X) await tx`UPDATE stores SET cover_image_id = ${await guardar(await capa(X), [1600, 600], [800, 300])}, primary_color = ${X.cor} WHERE id = ${S}`;
  await tx`UPDATE stores SET logo_image_id = ${logo} WHERE id = ${S}`;

  const cat = async (nome: string, pos: number) => (await tx`INSERT INTO menu_categories (tenant_id, store_id, name, position) VALUES (${T}, ${S}, ${nome}, ${pos}) RETURNING id`)[0].id as string;
  const produtos: { id: string; name: string; cents: number }[] = [];
  const prod = async (c: string, name: string, d: string, cents: number, img: string, pos: number, estoque: [number, number], destaque = false) => {
    const [r] = await tx`INSERT INTO products (tenant_id, store_id, category_id, name, description, price_cents, image_id, position, is_featured, stock_tracked, stock_qty, stock_min)
      VALUES (${T}, ${S}, ${c}, ${name}, ${d}, ${cents}, ${img}, ${pos}, ${destaque}, true, ${estoque[0]}, ${estoque[1]}) RETURNING id`;
    await tx`INSERT INTO stock_movements (tenant_id, store_id, product_id, kind, quantity, balance_after, note, created_by) VALUES (${T}, ${S}, ${r.id}, 'entrada', ${estoque[0]}, ${estoque[0]}, 'Compra da semana', ${U})`;
    produtos.push({ id: r.id, name, cents }); return r.id as string;
  };
  const grupo = async (n: string, min: number, max: number) => (await tx`INSERT INTO option_groups (tenant_id, store_id, name, min_choices, max_choices) VALUES (${T}, ${S}, ${n}, ${min}, ${max}) RETURNING id`)[0].id as string;
  if (X) {
    for (const [i, c] of X.cardapio.entries()) {
      const id = await cat(c.nome, i + 1);
      for (const [j, [nome, d, cents, ilu, fundo, estoque]] of c.itens.entries()) {
        const p = await prod(id, nome, d, cents, await guardar(await foto(`${ilu}.webp`, ...fundo)), j + 1, estoque, i === 0 && j < 2);
        if (c.montavel) for (const [k, [n, mais]] of (X.tamanhos ?? []).entries()) await tx`INSERT INTO product_sizes (tenant_id, store_id, product_id, name, price_cents, position) VALUES (${T}, ${S}, ${p}, ${n}, ${cents + mais}, ${k + 1})`;
      }
    }
    for (const [i, g] of X.grupos.entries()) {
      const id = await grupo(g.nome, g.min, g.max);
      for (const [k, [n, c]] of g.itens.entries()) await tx`INSERT INTO option_items (tenant_id, store_id, group_id, name, price_cents, position) VALUES (${T}, ${S}, ${id}, ${n}, ${c}, ${k + 1})`;
      for (const p of produtos.slice(0, X.cardapio[0].itens.length)) await tx`INSERT INTO product_option_groups (tenant_id, store_id, product_id, group_id, position) VALUES (${T}, ${S}, ${p.id}, ${id}, ${i + 1})`;
    }
  } else if (LOU) {
    const [ct, ce, cs, cb] = [await cat('Pizzas tradicionais', 1), await cat('Pizzas especiais', 2), await cat('Esfihas abertas', 3), await cat('Bebidas', 4)];
    await tx`UPDATE menu_categories SET kind = 'pizza', pizza_max_flavors = 2 WHERE id IN (${ct}, ${ce})`;
    const pizzas = [
      await prod(ct, 'Calabresa', 'Molho de tomate, mussarela, calabresa, cebola, orégano e azeitona.', 3500, f.pizza, 1, [42, 10], true),
      await prod(ct, 'Frango catupiry', 'Molho de tomate, frango, catupiry, mussarela, orégano e azeitona.', 3500, f.pizza3, 2, [28, 10], true),
      await prod(ct, 'Portuguesa', 'Molho de tomate, mussarela, presunto, ovo, cebola, ervilha, orégano e azeitona.', 3500, f.pizza2, 3, [8, 10]),
      await prod(ct, 'Marguerita', 'Molho de tomate, mussarela, tomate, parmesão, manjericão, orégano e azeitona.', 3500, f.pizza, 4, [19, 10]),
      await prod(ct, 'Quatro queijos', 'Molho de tomate, mussarela, catupiry, parmesão, cheddar, orégano e azeitona.', 3500, f.pizza3, 5, [24, 10])];
    const especial = await prod(ce, 'Carne de sol', 'Molho de tomate, mussarela, carne de sol, tomate, cebola, bacon, orégano e azeitona.', 4000, f.pizza2, 1, [16, 8]);
    await prod(cs, 'Esfiha de calabresa', '', 450, f.pizza, 1, [60, 20]);
    await prod(cb, 'Coca-Cola lata', '', 650, f.bebida, 1, [60, 24]);
    await prod(cb, 'Suco de laranja', 'Natural.', 1300, f.bebida, 2, [18, 6]);
    const borda = await grupo('Borda', 0, 1);
    for (const [n, c, p] of [['Borda catupiry', 0, 1], ['Borda cheddar', 300, 2], ['Borda chocolate', 700, 3]] as const) await tx`INSERT INTO option_items (tenant_id, store_id, group_id, name, price_cents, position) VALUES (${T}, ${S}, ${borda}, ${n}, ${c}, ${p})`;
    for (const p of [...pizzas, especial]) {
      const mais = p === especial ? 500 : 0;
      for (const [n, c, i] of [['P (4 fatias)', 3500, 1], ['M (6 fatias)', 4500, 2], ['G (8 fatias)', 5000, 3]] as const) await tx`INSERT INTO product_sizes (tenant_id, store_id, product_id, name, price_cents, position) VALUES (${T}, ${S}, ${p}, ${n}, ${c + mais}, ${i})`;
      await tx`INSERT INTO product_option_groups (tenant_id, store_id, product_id, group_id, position) VALUES (${T}, ${S}, ${p}, ${borda}, 1)`;
    }
  } else {
    const [cb, cp, cd] = [await cat('Hambúrgueres', 1), await cat('Bebidas', 2), await cat('Sobremesas', 3)];
    const xb = await prod(cb, 'X-Burger da Casa', 'Pão brioche, carne na brasa, queijo, alface e tomate.', 2890, f.burger, 1, [42, 10], true);
    const xc = await prod(cb, 'Duplo Cheddar', 'Duas carnes, cheddar cremoso e cebola crocante.', 3690, f.ambar, 2, [28, 10], true);
    const xs = await prod(cb, 'Smash da Brasa', 'Carne prensada na chapa, queijo e molho da casa.', 2490, f.escuro, 3, [8, 10]);
    await prod(cp, 'Refrigerante 350 ml', 'Lata bem gelada.', 700, f.bebida, 1, [60, 24]);
    await prod(cp, 'Suco de laranja', 'Natural, feito na hora.', 990, f.bebida, 2, [18, 6]);
    await prod(cd, 'Bolo de chocolate', 'Fatia com calda.', 1490, f.doce, 1, [5, 6]);
    const [ponto, extra] = [await grupo('Ponto da carne', 1, 1), await grupo('Turbine seu lanche', 0, 3)];
    for (const [g, n, c, p] of [[ponto, 'Ao ponto', 0, 1], [ponto, 'Bem passado', 0, 2], [extra, 'Bacon', 500, 1], [extra, 'Cheddar extra', 400, 2], [extra, 'Ovo', 300, 3]] as const)
      await tx`INSERT INTO option_items (tenant_id, store_id, group_id, name, price_cents, position) VALUES (${T}, ${S}, ${g}, ${n}, ${c}, ${p})`;
    for (const p of [xb, xc, xs]) await tx`INSERT INTO product_option_groups (tenant_id, store_id, product_id, group_id, position) VALUES (${T}, ${S}, ${p}, ${ponto}, 1), (${T}, ${S}, ${p}, ${extra}, 2)`;
  }
  const [area] = await tx`INSERT INTO delivery_areas (tenant_id, store_id, name, fee_cents, min_order_cents, eta_minutes) VALUES (${T}, ${S}, ${BAIRRO}, ${TAXA}, 0, ${LOU ? 45 : 40}) RETURNING id`;
  if (!LOU) await tx`INSERT INTO delivery_areas (tenant_id, store_id, name, fee_cents, min_order_cents, eta_minutes) VALUES (${T}, ${S}, 'Plano Diretor Sul', 800, 0, 50)`;
  for (let i = 1; i <= 6; i++) await tx`INSERT INTO store_tables (tenant_id, store_id, name, position) VALUES (${T}, ${S}, ${`Mesa ${i}`}, ${i})`;

  let numero = 0;
  const nomes = ['Ana (demo)', 'Bruno (demo)', 'Carla (demo)', 'Diego (demo)', 'Elisa (demo)', 'Fábio (demo)', 'Gabi (demo)', 'Hugo (demo)'];
  const pedido = async (quando: Date, status: string, canal: 'online' | 'balcao', entrega: boolean, idx: number) => {
    const itens = [pick(produtos.slice(0, LOU ? 5 : 3)), pick(produtos.slice(LOU ? 7 : 3))].map((p, i) => ({ ...p, q: i ? 1 : 1 + Math.floor(rnd() * 2) }));
    const sub = itens.reduce((a, i) => a + i.cents * i.q, 0), taxa = entrega ? TAXA : 0;
    const [o] = await tx`INSERT INTO orders (tenant_id, store_id, number, channel, status, fulfillment, customer_name, customer_phone, delivery_area_id, area_name, street, street_number, payment_method, subtotal_cents, delivery_fee_cents, total_cents, eta_minutes, idempotency_key, request_hash, created_at, updated_at)
      VALUES (${T}, ${S}, ${++numero}, ${canal}, ${status}, ${entrega ? 'entrega' : 'retirada'}, ${nomes[idx % nomes.length]}, ${'639000000' + String(10 + (idx % 8))}, ${entrega ? area.id : null}, ${entrega ? BAIRRO : null}, ${entrega ? 'Rua Exemplo' : null}, ${entrega ? String(100 + idx) : null},
        ${pick(LOU ? ['cartao', 'dinheiro'] as const : ['pix', 'cartao', 'dinheiro'] as const)}, ${sub}, ${taxa}, ${sub + taxa}, 40, ${randomUUID()}, 'demo', ${quando}, ${quando}) RETURNING id`;
    for (const [i, it] of itens.entries()) await tx`INSERT INTO order_items (tenant_id, store_id, order_id, product_id, name, size_name, unit_price_cents, quantity, line_total_cents, position) VALUES (${T}, ${S}, ${o.id}, ${it.id}, ${it.name}, ${i ? null : LOU ? 'P (4 fatias)' : X?.tamanhos?.[0][0] ?? null}, ${it.cents}, ${it.q}, ${it.cents * it.q}, ${i + 1})`;
    const caminho = ['novo', 'confirmado', 'em_preparo', 'pronto', ...(entrega ? ['saiu_entrega'] : []), 'concluido'];
    const ate = caminho.indexOf(status);
    for (let i = 0; i <= ate; i++) await tx`INSERT INTO order_status_history (tenant_id, store_id, order_id, from_status, to_status, actor_user_id, created_at) VALUES (${T}, ${S}, ${o.id}, ${i ? caminho[i - 1] : null}, ${caminho[i]}, ${U}, ${new Date(quando.getTime() + i * 6 * 60_000)})`;
  };
  const agora = Date.now(), min = 60_000, dia = 24 * 60 * min;
  let idx = 0;
  for (let d = 13; d >= 1; d--) for (let n = 0; n < 5 + Math.floor(rnd() * 6) + (d % 7 < 2 ? 4 : 0); n++)
    await pedido(new Date(agora - d * dia - Math.floor(rnd() * 180) * min), 'concluido', rnd() < 0.7 ? 'online' : 'balcao', rnd() < 0.6, idx++);
  for (let n = 0; n < 9; n++) { const online = rnd() < 0.75; await pedido(new Date(agora - (170 - n * 13) * min), 'concluido', online ? 'online' : 'balcao', online, idx++); }
  for (const [m, st2, e] of [[31, 'saiu_entrega', true], [26, 'saiu_entrega', true], [19, 'pronto', true], [14, 'em_preparo', true], [11, 'em_preparo', false], [7, 'confirmado', true]] as const)
    await pedido(new Date(agora - m * min), st2, 'online', e, idx++);
  await tx`UPDATE stores SET order_seq = ${numero} WHERE id = ${S}`;

  const hoje = (d: number) => new Date(agora + d * dia).toISOString().slice(0, 10);
  for (const [desc, c, v, venc, pago] of [['Carnes e pães', 'insumos', 98000, -6, -6], ['Embalagens', 'embalagens', 21000, -4, -4], ['Energia', 'contas', 38000, -2, -2], ['Aluguel', 'aluguel', 180000, 5, null], ['Hortifruti', 'insumos', 14500, 2, null]] as const)
    await tx`INSERT INTO expenses (tenant_id, store_id, description, category, amount_cents, due_date, paid_on, created_by) VALUES (${T}, ${S}, ${desc}, ${c}, ${v}, ${hoje(venc)}, ${pago === null ? null : hoje(pago)}, ${U})`;
  const [cx] = await tx`INSERT INTO cash_sessions (tenant_id, store_id, opened_by, opened_at, opening_cents) VALUES (${T}, ${S}, ${U}, ${new Date(agora - 180 * min)}, 20000) RETURNING id`;
  await tx`INSERT INTO cash_movements (tenant_id, store_id, session_id, kind, amount_cents, reason, created_by) VALUES (${T}, ${S}, ${cx.id}, 'suprimento', 5000, 'Troco extra', ${U}), (${T}, ${S}, ${cx.id}, 'sangria', 8000, 'Guardado no cofre', ${U})`;
  console.log(`Loja fictícia criada com ${numero} pedidos de demonstração.`);
});
await sql.end();
