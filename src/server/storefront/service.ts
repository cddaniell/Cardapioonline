import type { PizzaRule } from '@/lib/cart';
import type { ZoneShape } from '@/lib/zones';
import { zoneShape } from '../stores/settings';
import type { Tx } from '../db';
import { mediaUrl, type MediaRef } from '../media/storage';
import { storeAcceptsPixOnline } from '../payments/pix';
import { toLatLng } from '@/lib/geo';
import { MIN_PUBLIC_REVIEWS, storeRating } from '../reviews/service';
import { storeState, type SpecialDay, type StoreState, type WeeklyShift } from '@/lib/hours';

/**
 * Dados da vitrine pública (/loja/[slug]). Roda em escopo de plataforma, por isso TODA consulta
 * filtra explicitamente pelo id da loja encontrada pelo slug. Só sai o que o cliente pode ver:
 * nada de tenant_id, ids de usuário, auditoria ou itens arquivados/ocultos.
 */
export interface PublicProduct {
  id: string; name: string; description: string; priceCents: number; available: boolean; featured: boolean;
  /** Preço "de" (riscado), quando há promoção. */
  compareAtCents: number | null; combo: boolean;
  imageUrl: string | null; imageLargeUrl: string | null;
  sizes: { id: string; name: string; priceCents: number }[];
  groups: { id: string; name: string; min: number; max: number; items: { id: string; name: string; priceCents: number; productId?: string | null }[] }[];
}
export interface PublicCategory { id: string; name: string; description: string; kind: 'normal' | 'pizza'; maxFlavors: number; products: PublicProduct[] }
export interface PublicStore {
  name: string; slug: string; segment: string; description: string; whatsapp: string | null; instagram: string | null;
  address: string | null; location: { lat: number; lng: number } | null; city: string | null; state: string | null; primaryColor: string; secondaryColor: string;
  logoUrl: string | null; coverUrl: string | null; coverLargeUrl: string | null;
  timezone: string; weekly: WeeklyShift[]; status: StoreState | null;
  delivery: boolean; pickup: boolean; pickupEta: number; payments: { cash: boolean; card: boolean; pix: boolean };
  /** bairros: o cliente escolhe na lista. mapa: o cliente marca no mapa e a zona sai sozinha. */
  deliveryMode: 'bairros' | 'mapa';
  /** A loja exige a localização no mapa nos pedidos de entrega (sempre no modo mapa). */
  requireLocation: boolean;
  areas: { id: string; name: string; feeCents: number; minOrderCents: number; etaMinutes: number; zone: ZoneShape | null; color: string | null }[];
  pizzaRule: PizzaRule; categories: PublicCategory[]; preview: boolean;
  /** Loja de demonstração: mostra o cardápio, mas não recebe pedidos. */
  demo: boolean;
  /** Aceita Pix online pelo Asaas (pagar agora, pelo celular). */
  pixOnline: boolean;
  /** Média das avaliações dos clientes; null com menos de MIN_PUBLIC_REVIEWS notas. */
  rating: { average: number; count: number } | null;
}

interface StoreRow {
  id: string; name: string; slug: string; segment: string; description: string; whatsapp: string | null; instagram: string | null;
  street: string | null; number: string | null; district: string | null; city: string | null; state: string | null;
  primary_color: string; secondary_color: string; timezone: string; orders_paused: boolean; paused_until: Date | null;
  delivery_mode: 'bairros' | 'mapa'; require_location: boolean; accepts_delivery: boolean; accepts_pickup: boolean; pickup_eta_minutes: number; pay_cash: boolean; pay_card: boolean; pay_pix: boolean;
  latitude: string | null; longitude: string | null;
  pizza_price_rule: PizzaRule; logo: MediaRef | null; cover: MediaRef | null; is_demo: boolean;
}

const storeColumns = (tx: Tx) => tx`
  s.id, s.name, s.slug, s.segment, s.description, s.whatsapp, s.instagram, s.street, s.number, s.district, s.city, s.state,
  s.primary_color, s.secondary_color, s.timezone, s.orders_paused, s.paused_until, s.delivery_mode, s.require_location, s.accepts_delivery, s.accepts_pickup,
  s.pickup_eta_minutes, s.pay_cash, s.pay_card, s.pay_pix, s.pizza_price_rule, s.is_demo, s.latitude, s.longitude,
  (SELECT json_build_object('storage', m.storage, 'key_large', m.key_large, 'key_small', m.key_small) FROM media_files m WHERE m.id = s.logo_image_id AND m.store_id = s.id) AS logo,
  (SELECT json_build_object('storage', m.storage, 'key_large', m.key_large, 'key_small', m.key_small) FROM media_files m WHERE m.id = s.cover_image_id AND m.store_id = s.id) AS cover`;

/** Loja publicada e ativa; ou, com `memberUserId`, prévia para quem tem vínculo ativo com o estabelecimento. */
export async function findStorefront(tx: Tx, slug: string, memberUserId?: string | null): Promise<(StoreRow & { preview: boolean }) | null> {
  const [pub] = await tx<StoreRow[]>`
    SELECT ${storeColumns(tx)} FROM stores s JOIN tenants t ON t.id = s.tenant_id
    WHERE s.slug = ${slug} AND s.is_published AND s.deleted_at IS NULL AND t.status = 'ativo' AND t.deleted_at IS NULL`;
  if (pub) return { ...pub, preview: false };
  if (!memberUserId) return null;
  const [own] = await tx<StoreRow[]>`
    SELECT ${storeColumns(tx)} FROM stores s
    JOIN tenant_memberships mb ON mb.tenant_id = s.tenant_id AND mb.user_id = ${memberUserId} AND mb.status = 'ativo'
    WHERE s.slug = ${slug} AND s.deleted_at IS NULL`;
  return own ? { ...own, preview: true } : null;
}

export async function loadStorefront(tx: Tx, slug: string, memberUserId?: string | null, now = new Date()): Promise<PublicStore | null> {
  return (await loadStorefrontWithIds(tx, slug, memberUserId, now))?.store ?? null;
}

/**
 * Cardápio da loja para a equipe (PDV e comandas): mesma montagem e mesmas regras de preço da vitrine,
 * pela loja do tenant da sessão (publicada ou não). Rodar com `withTenant`.
 */
export async function loadStoreForStaff(tx: Tx, storeId: string, now = new Date()): Promise<PublicStore | null> {
  const [s] = await tx<StoreRow[]>`SELECT ${storeColumns(tx)} FROM stores s WHERE s.id = ${storeId} AND s.deleted_at IS NULL`;
  return s ? build(tx, { ...s, preview: true }, now) : null;
}

/**
 * Igual à vitrine, mais os ids internos da loja (só para uso no servidor, ex.: gravar o pedido).
 * `lock` trava a linha da loja (numeração dos pedidos).
 */
export async function loadStorefrontWithIds(tx: Tx, slug: string, memberUserId?: string | null, now = new Date()) {
  const s = await findStorefront(tx, slug, memberUserId);
  if (!s) return null;
  return { storeId: s.id, tenantId: (await tx`SELECT tenant_id FROM stores WHERE id = ${s.id}`)[0].tenant_id as string, store: await build(tx, s, now) };
}

async function build(tx: Tx, s: StoreRow & { preview: boolean }, now: Date): Promise<PublicStore> {

  // Tudo de uma vez: as consultas vão juntas pela mesma conexão (menos idas e voltas ao banco).
  const [weeklyRows, specialRows, areaRows, cats, products, pixOn, ratingRow] = await Promise.all([
    tx<{ weekday: number; opens_at: string; closes_at: string }[]>`
      SELECT weekday, opens_at::text, closes_at::text FROM business_hours WHERE store_id = ${s.id} ORDER BY weekday, position, opens_at`,
    tx<{ day: string; closed: boolean; opens_at: string | null; closes_at: string | null }[]>`
      SELECT day::text, closed, opens_at::text, closes_at::text FROM special_days WHERE store_id = ${s.id} AND day BETWEEN current_date - 2 AND current_date + 10`,

    // Só os bairros ou só as zonas, conforme o jeito de cobrar a entrega da loja.
    tx<{ id: string; name: string; fee_cents: number; min_order_cents: number; eta_minutes: number; zone_kind: string; radius_m: number | null; polygon: [number, number][] | null; color: string | null }[]>`
      SELECT id, name, fee_cents, min_order_cents, eta_minutes, zone_kind, radius_m, polygon, color FROM delivery_areas
      WHERE store_id = ${s.id} AND archived_at IS NULL AND is_active AND (zone_kind = 'bairro') = ${s.delivery_mode === 'bairros'} ORDER BY position, name`,

    tx<{ id: string; name: string; description: string; kind: 'normal' | 'pizza'; pizza_max_flavors: number }[]>`
      SELECT id, name, description, kind, pizza_max_flavors FROM menu_categories
      WHERE store_id = ${s.id} AND archived_at IS NULL AND is_visible ORDER BY position, created_at`,
    tx<{ id: string; category_id: string; name: string; description: string; price_cents: number; compare_at_cents: number | null; kind: 'produto' | 'combo'; is_available: boolean; is_featured: boolean; image: MediaRef | null; sizes: { id: string; name: string; price_cents: number }[]; groups: { id: string; name: string; min: number; max: number; items: { id: string; name: string; price_cents: number; product_id: string | null }[] }[] }[]>`
      SELECT p.id, p.category_id, p.name, p.description, p.price_cents, p.compare_at_cents, p.kind, p.is_available, p.is_featured,
        (SELECT json_build_object('storage', m.storage, 'key_large', m.key_large, 'key_small', m.key_small) FROM media_files m WHERE m.id = p.image_id AND m.store_id = p.store_id) AS image,
        coalesce((SELECT json_agg(json_build_object('id', z.id, 'name', z.name, 'price_cents', z.price_cents) ORDER BY z.position) FROM product_sizes z WHERE z.product_id = p.id AND z.store_id = p.store_id), '[]') AS sizes,
        coalesce((SELECT json_agg(json_build_object('id', g.id, 'name', g.name, 'min', g.min_choices, 'max', g.max_choices,
            'items', coalesce((SELECT json_agg(json_build_object('id', i.id, 'name', coalesce(lp.name, i.name), 'price_cents', i.price_cents, 'product_id', i.product_id) ORDER BY i.position)
              FROM option_items i LEFT JOIN products lp ON lp.id = i.product_id AND lp.store_id = i.store_id
              WHERE i.group_id = g.id AND i.store_id = g.store_id AND i.archived_at IS NULL AND i.is_available
                -- Opção de combo segue o produto: esgotado ou arquivado some da escolha.
                AND (i.product_id IS NULL OR (lp.id IS NOT NULL AND lp.is_available AND lp.archived_at IS NULL))), '[]')) ORDER BY pg.position)
          FROM product_option_groups pg JOIN option_groups g ON g.id = pg.group_id AND g.store_id = pg.store_id AND g.archived_at IS NULL
          WHERE pg.product_id = p.id AND pg.store_id = p.store_id), '[]') AS groups
      FROM products p
      WHERE p.store_id = ${s.id} AND p.archived_at IS NULL AND p.category_id IN (SELECT c.id FROM menu_categories c WHERE c.store_id = ${s.id} AND c.archived_at IS NULL AND c.is_visible)
      ORDER BY p.position, p.created_at`,
    !s.preview && !s.is_demo && s.pay_pix ? storeAcceptsPixOnline(tx, s.id) : Promise.resolve(false),
    storeRating(tx, s.id),
  ]);
  const weekly = weeklyRows.map(r => ({ weekday: r.weekday, opens: r.opens_at.slice(0, 5), closes: r.closes_at.slice(0, 5) }));
  const specials: SpecialDay[] = specialRows.map(r => ({ date: r.day, closed: r.closed, opens: r.opens_at?.slice(0, 5), closes: r.closes_at?.slice(0, 5) }));
  // Sem nenhum horário cadastrado a vitrine não afirma "aberta" nem "fechada" (só mostra a pausa, se houver).
  const hasHours = weekly.length > 0 || specials.length > 0;
  const state = storeState(now, s.timezone, weekly, specials, { paused: s.orders_paused, until: s.paused_until });
  const status = hasHours || state.state === 'pausada' ? state : null;
  const areas = areaRows.map(a => ({ id: a.id, name: a.name, feeCents: a.fee_cents, minOrderCents: a.min_order_cents, etaMinutes: a.eta_minutes, zone: zoneShape(a), color: a.color }));



  const categories: PublicCategory[] = cats.map(c => ({
    id: c.id, name: c.name, description: c.description, kind: c.kind, maxFlavors: c.pizza_max_flavors,
    products: products.filter(p => p.category_id === c.id).map(p => ({
      id: p.id, name: p.name, description: p.description, priceCents: p.price_cents, compareAtCents: p.compare_at_cents, combo: p.kind === 'combo',
      // Etapa obrigatória sem opção disponível (ex.: todas as bebidas do combo esgotadas) = produto esgotado.
      available: p.is_available && !p.groups.some(g => g.items.length < g.min), featured: p.is_featured,
      imageUrl: mediaUrl(p.image, 'small'), imageLargeUrl: mediaUrl(p.image, 'large'),
      sizes: p.sizes.map(z => ({ id: z.id, name: z.name, priceCents: z.price_cents })),
      // Grupo opcional sem nenhuma opção disponível some; obrigatório continua (e trava a compra até a loja corrigir).
      groups: p.groups.filter(g => g.items.length > 0 || g.min > 0).map(g => ({ id: g.id, name: g.name, min: g.min, max: g.max, items: g.items.map(i => ({ id: i.id, name: i.name, priceCents: i.price_cents, productId: i.product_id })) })),
    })),
  })).filter(c => c.products.length > 0);

  const address = s.street ? [s.street, s.number, s.district].filter(Boolean).join(', ') : null;
  return {
    name: s.name, slug: s.slug, segment: s.segment, description: s.description, whatsapp: s.whatsapp, instagram: s.instagram,
    address, location: toLatLng(s.latitude, s.longitude), city: s.city, state: s.state, primaryColor: s.primary_color, secondaryColor: s.secondary_color,
    logoUrl: mediaUrl(s.logo, 'large'), coverUrl: mediaUrl(s.cover, 'small'), coverLargeUrl: mediaUrl(s.cover, 'large'),
    timezone: s.timezone, weekly, status,
    deliveryMode: s.delivery_mode, requireLocation: s.delivery_mode === 'mapa' || s.require_location, delivery: s.accepts_delivery, pickup: s.accepts_pickup, pickupEta: s.pickup_eta_minutes,
    payments: { cash: s.pay_cash, card: s.pay_card, pix: s.pay_pix }, areas,
    pizzaRule: s.pizza_price_rule, categories, preview: s.preview, demo: s.is_demo,
    pixOnline: pixOn,
    rating: ratingRow.count >= MIN_PUBLIC_REVIEWS ? ratingRow : null,
  };
}
