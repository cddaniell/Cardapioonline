import type { Tx } from '../db';
import { AppError } from '../errors';
import { audit } from '../audit';
import { mediaUrl } from '../media/storage';
import type { ZoneInput } from '@/lib/zone-validation';
import type { ZoneShape } from '@/lib/zones';
import { isTimezone, isUf, localDate, storeState, weeklyProblem, type SpecialDay, type WeeklyShift } from '@/lib/hours';

/**
 * Configurações operacionais da loja: horários, datas especiais, pausa, entrega, pagamento, logo e capa.
 * Todas as funções rodam com `withTenant`: o RLS limita ao tenant da sessão, e cada consulta filtra por store_id.
 */
export interface Who { tenantId: string; userId: string; ip?: string | null }

const hhmm = (t: string) => t.slice(0, 5);

export async function loadHours(tx: Tx, storeId: string) {
  const weekly = (await tx<{ weekday: number; opens_at: string; closes_at: string }[]>`
    SELECT weekday, opens_at::text, closes_at::text FROM business_hours WHERE store_id = ${storeId} ORDER BY weekday, position, opens_at`)
    .map(r => ({ weekday: r.weekday, opens: hhmm(r.opens_at), closes: hhmm(r.closes_at) }));
  const specials = (await tx<{ id: string; day: string; closed: boolean; opens_at: string | null; closes_at: string | null; note: string }[]>`
    SELECT id, day::text, closed, opens_at::text, closes_at::text, note FROM special_days
    WHERE store_id = ${storeId} AND day >= current_date - 1 ORDER BY day`)
    .map(r => ({ id: r.id, date: r.day, closed: r.closed, opens: r.opens_at ? hhmm(r.opens_at) : null, closes: r.closes_at ? hhmm(r.closes_at) : null, note: r.note }));
  return { weekly, specials };
}

/** Troca a grade da semana inteira de uma vez (é o que a tela edita). */
export async function saveWeeklyHours(tx: Tx, storeId: string, w: Who, timezone: string, shifts: WeeklyShift[], place?: { city: string; state: string }) {
  if (!isTimezone(timezone)) throw new AppError('invalido', 'Fuso horário inválido.');
  if (place && !isUf(place.state)) throw new AppError('invalido', 'Escolha o estado da loja.');
  const problem = weeklyProblem(shifts);
  if (problem) throw new AppError('invalido', problem);
  const r = place
    ? await tx`UPDATE stores SET timezone = ${timezone}, city = ${place.city}, state = ${place.state} WHERE id = ${storeId} AND deleted_at IS NULL`
    : await tx`UPDATE stores SET timezone = ${timezone} WHERE id = ${storeId} AND deleted_at IS NULL`;
  if (r.count === 0) throw new AppError('nao_encontrado', 'Loja não encontrada.');
  await tx`DELETE FROM business_hours WHERE store_id = ${storeId}`;
  for (const [i, s] of shifts.entries())
    await tx`INSERT INTO business_hours (tenant_id, store_id, weekday, opens_at, closes_at, position) VALUES (${w.tenantId}, ${storeId}, ${s.weekday}, ${s.opens}, ${s.closes}, ${i})`;
  await audit(tx, { tenantId: w.tenantId, actorUserId: w.userId, action: 'loja.horarios_alterados', targetType: 'store', targetId: storeId, metadata: { turnos: shifts.length, fuso: timezone, ...(place ? { cidade: place.city, uf: place.state } : {}) }, ip: w.ip });
}

export async function addSpecialDay(tx: Tx, storeId: string, w: Who, d: { date: string; closed: boolean; opens: string | null; closes: string | null; note: string }) {
  const [s] = await tx`SELECT timezone FROM stores WHERE id = ${storeId} AND deleted_at IS NULL`;
  if (!s) throw new AppError('nao_encontrado', 'Loja não encontrada.');
  if (d.date < localDate(new Date(), s.timezone)) throw new AppError('invalido', 'Escolha hoje ou uma data futura.');
  if (!d.closed && (!d.opens || !d.closes)) throw new AppError('invalido', 'Informe o horário de abrir e de fechar.');
  const [row] = await tx`
    INSERT INTO special_days (tenant_id, store_id, day, closed, opens_at, closes_at, note)
    VALUES (${w.tenantId}, ${storeId}, ${d.date}, ${d.closed}, ${d.closed ? null : d.opens}, ${d.closed ? null : d.closes}, ${d.note})
    ON CONFLICT (store_id, day) DO UPDATE SET closed = EXCLUDED.closed, opens_at = EXCLUDED.opens_at, closes_at = EXCLUDED.closes_at, note = EXCLUDED.note
    RETURNING id`;
  await audit(tx, { tenantId: w.tenantId, actorUserId: w.userId, action: 'loja.data_especial', targetType: 'special_day', targetId: row.id, metadata: { dia: d.date, fechado: d.closed }, ip: w.ip });
}

export async function removeSpecialDay(tx: Tx, storeId: string, w: Who, id: string) {
  const r = await tx`DELETE FROM special_days WHERE id = ${id} AND store_id = ${storeId}`;
  if (r.count === 0) throw new AppError('nao_encontrado', 'Data não encontrada.');
  await audit(tx, { tenantId: w.tenantId, actorUserId: w.userId, action: 'loja.data_especial_removida', targetType: 'special_day', targetId: id, ip: w.ip });
}

/** Pausa os pedidos: por alguns minutos ou até reabrir manualmente (minutes = null). `off` reabre. */
export async function setPause(tx: Tx, storeId: string, w: Who, p: { off: true } | { minutes: number | null }) {
  const until = 'off' in p || p.minutes === null ? null : new Date(Date.now() + p.minutes * 60_000);
  const paused = !('off' in p);
  const r = await tx`UPDATE stores SET orders_paused = ${paused}, paused_until = ${until} WHERE id = ${storeId} AND deleted_at IS NULL`;
  if (r.count === 0) throw new AppError('nao_encontrado', 'Loja não encontrada.');
  await audit(tx, { tenantId: w.tenantId, actorUserId: w.userId, action: paused ? 'loja.pedidos_pausados' : 'loja.pedidos_retomados', targetType: 'store', targetId: storeId, metadata: paused ? { ate: until?.toISOString() ?? 'reabrir manualmente' } : {}, ip: w.ip });
}

export interface StoreOps {
  id: string; slug: string; timezone: string; city: string | null; state: string | null; orders_paused: boolean; paused_until: Date | null;
  accepts_delivery: boolean; accepts_pickup: boolean; pickup_eta_minutes: number; pay_cash: boolean; pay_card: boolean; pay_pix: boolean;
  logo: { storage: string; key_large: string; key_small: string } | null; cover: { storage: string; key_large: string; key_small: string } | null;
}

export async function loadStoreOps(tx: Tx, storeId: string) {
  const [s] = await tx<StoreOps[]>`
    SELECT s.id, s.slug, s.timezone, s.city, s.state, s.orders_paused, s.paused_until, s.accepts_delivery, s.accepts_pickup, s.pickup_eta_minutes, s.pay_cash, s.pay_card, s.pay_pix,
      CASE WHEN l.id IS NULL THEN NULL ELSE json_build_object('storage', l.storage, 'key_large', l.key_large, 'key_small', l.key_small) END AS logo,
      CASE WHEN c.id IS NULL THEN NULL ELSE json_build_object('storage', c.storage, 'key_large', c.key_large, 'key_small', c.key_small) END AS cover
    FROM stores s LEFT JOIN media_files l ON l.id = s.logo_image_id LEFT JOIN media_files c ON c.id = s.cover_image_id
    WHERE s.id = ${storeId} AND s.deleted_at IS NULL`;
  if (!s) throw new AppError('nao_encontrado', 'Loja não encontrada.');
  return { ...s, logoUrl: mediaUrl(s.logo, 'large'), coverUrl: mediaUrl(s.cover, 'small') };
}

/** Situação agora (aberta, fechada, pausada), calculada no fuso da loja. */
export async function currentState(tx: Tx, storeId: string, now = new Date()) {
  const ops = await loadStoreOps(tx, storeId);
  const { weekly, specials } = await loadHours(tx, storeId);
  return { ops, weekly, specials, state: storeState(now, ops.timezone, weekly, specials as SpecialDay[], { paused: ops.orders_paused, until: ops.paused_until }) };
}

// Entrega e pagamento ----------------------------------------------------------------------

export interface AreaInput { id?: string; name: string; feeCents: number; minOrderCents: number; etaMinutes: number; active: boolean }
export interface FulfillmentInput {
  delivery: boolean; pickup: boolean; pickupEta: number; cash: boolean; card: boolean; pix: boolean; areas: AreaInput[];
}

export function listAreas(tx: Tx, storeId: string) {
  return tx<{ id: string; name: string; fee_cents: number; min_order_cents: number; eta_minutes: number; is_active: boolean }[]>`
    SELECT id, name, fee_cents, min_order_cents, eta_minutes, is_active FROM delivery_areas
    WHERE store_id = ${storeId} AND archived_at IS NULL AND zone_kind = 'bairro' ORDER BY position, name`;
}

/** Salva tudo da tela "Entrega e pagamento". Bairro removido é arquivado; mudança de taxa fica na auditoria. */
export async function saveFulfillment(tx: Tx, storeId: string, w: Who, d: FulfillmentInput) {
  if (!d.delivery && !d.pickup) throw new AppError('invalido', 'Ligue a entrega, a retirada ou as duas.');
  if (!d.cash && !d.card && !d.pix) throw new AppError('invalido', 'Escolha pelo menos uma forma de pagamento.');
  const mode = await deliveryMode(tx, storeId);
  if (d.delivery && mode === 'bairros' && !d.areas.some(a => a.active)) throw new AppError('invalido', 'Para entregar, cadastre pelo menos um bairro ativo.');
  if (d.delivery && mode === 'mapa' && (await listZones(tx, storeId)).every(z => !z.is_active)) throw new AppError('invalido', 'Para entregar, cadastre pelo menos uma zona ativa no mapa.');
  const names = d.areas.map(a => a.name.trim().toLocaleLowerCase('pt-BR'));
  if (new Set(names).size !== names.length) throw new AppError('invalido', 'Há bairros com o mesmo nome.');
  if (d.areas.length > 200) throw new AppError('limite', 'Limite de 200 bairros.');

  const r = await tx`UPDATE stores SET accepts_delivery = ${d.delivery}, accepts_pickup = ${d.pickup}, pickup_eta_minutes = ${d.pickupEta},
      pay_cash = ${d.cash}, pay_card = ${d.card}, pay_pix = ${d.pix} WHERE id = ${storeId} AND deleted_at IS NULL`;
  if (r.count === 0) throw new AppError('nao_encontrado', 'Loja não encontrada.');

  const old = await tx<{ id: string; name: string; fee_cents: number }[]>`SELECT id, name, fee_cents FROM delivery_areas WHERE store_id = ${storeId} AND archived_at IS NULL AND zone_kind = 'bairro' FOR UPDATE`;
  const kept = new Set<string>();
  const feeChanges: { bairro: string; antes: number | null; depois: number }[] = [];
  // Primeiro arquiva os removidos, para um nome removido poder ser reaproveitado.
  const keepIds = new Set(d.areas.filter(a => a.id).map(a => a.id!));
  for (const a of d.areas) if (a.id && !old.some(o => o.id === a.id)) throw new AppError('invalido', 'Bairro inválido.');
  const removed = old.filter(o => !keepIds.has(o.id)).map(o => o.id);
  if (removed.length) await tx`UPDATE delivery_areas SET archived_at = now() WHERE id = ANY(${removed}::uuid[])`;
  for (const [i, a] of d.areas.entries()) {
    const prev = a.id ? old.find(o => o.id === a.id) : undefined;
    if (!prev || prev.fee_cents !== a.feeCents) feeChanges.push({ bairro: a.name, antes: prev?.fee_cents ?? null, depois: a.feeCents });
    if (prev) {
      kept.add(prev.id);
      await tx`UPDATE delivery_areas SET name = ${a.name}, fee_cents = ${a.feeCents}, min_order_cents = ${a.minOrderCents}, eta_minutes = ${a.etaMinutes}, is_active = ${a.active}, position = ${i + 1} WHERE id = ${prev.id}`;
    } else {
      await tx`INSERT INTO delivery_areas (tenant_id, store_id, name, fee_cents, min_order_cents, eta_minutes, is_active, position)
        VALUES (${w.tenantId}, ${storeId}, ${a.name}, ${a.feeCents}, ${a.minOrderCents}, ${a.etaMinutes}, ${a.active}, ${i + 1})`;
    }
  }
  await audit(tx, { tenantId: w.tenantId, actorUserId: w.userId, action: 'loja.entrega_pagamento', targetType: 'store', targetId: storeId,
    metadata: { entrega: d.delivery, retirada: d.pickup, dinheiro: d.cash, cartao: d.card, pix: d.pix, bairros: d.areas.length, taxas: feeChanges.slice(0, 50) }, ip: w.ip });
}

// Logo e capa ------------------------------------------------------------------------------

export async function setStoreImage(tx: Tx, storeId: string, w: Who, which: 'logo' | 'capa', imageId: string | null) {
  if (imageId) {
    const [img] = await tx`SELECT 1 FROM media_files WHERE id = ${imageId} AND store_id = ${storeId}`;
    if (!img) throw new AppError('invalido', 'Imagem inválida.');
  }
  const r = which === 'logo'
    ? await tx`UPDATE stores SET logo_image_id = ${imageId} WHERE id = ${storeId} AND deleted_at IS NULL`
    : await tx`UPDATE stores SET cover_image_id = ${imageId} WHERE id = ${storeId} AND deleted_at IS NULL`;
  if (r.count === 0) throw new AppError('nao_encontrado', 'Loja não encontrada.');
  await audit(tx, { tenantId: w.tenantId, actorUserId: w.userId, action: imageId ? `loja.${which}_alterada` : `loja.${which}_removida`, targetType: 'store', targetId: storeId, ip: w.ip });
}

// Localização da loja no mapa ---------------------------------------------------------------

export async function loadStoreLocation(tx: Tx, storeId: string) {
  const [s] = await tx`SELECT latitude, longitude FROM stores WHERE id = ${storeId}`;
  return s && s.latitude != null ? { lat: Number(s.latitude), lng: Number(s.longitude) } : null;
}

/** Ponto da loja no mapa: aparece no cardápio ("Como chegar") e centraliza o mapa do cliente. */
export async function saveStoreLocation(tx: Tx, storeId: string, w: Who, loc: { lat: number; lng: number } | null) {
  if (!loc && (await listZones(tx, storeId)).some(z => z.zone_kind === 'raio'))
    throw new AppError('conflito', 'Há zonas de entrega por raio, que medem a distância a partir da loja. Apague essas zonas antes de tirar a localização.');
  const r = await tx`UPDATE stores SET latitude = ${loc?.lat ?? null}, longitude = ${loc?.lng ?? null} WHERE id = ${storeId} AND deleted_at IS NULL`;
  if (r.count === 0) throw new AppError('nao_encontrado', 'Loja não encontrada.');
  await audit(tx, { tenantId: w.tenantId, actorUserId: w.userId, action: 'loja.localizacao', targetType: 'store', targetId: storeId, metadata: { marcada: !!loc }, ip: w.ip });
}

// Zonas de entrega no mapa ---------------------------------------------------------------------

export interface ZoneRow {
  id: string; name: string; fee_cents: number; min_order_cents: number; eta_minutes: number; is_active: boolean;
  zone_kind: 'raio' | 'poligono'; radius_m: number | null; polygon: [number, number][] | null; color: string | null;
}
export const zoneShape = (z: { zone_kind: string; radius_m: number | null; polygon: [number, number][] | null }): ZoneShape | null =>
  z.zone_kind === 'raio' ? { kind: 'raio', radiusM: z.radius_m! } : z.zone_kind === 'poligono' ? { kind: 'poligono', polygon: z.polygon! } : null;

export async function deliveryMode(tx: Tx, storeId: string): Promise<'bairros' | 'mapa'> {
  const [s] = await tx`SELECT delivery_mode FROM stores WHERE id = ${storeId}`;
  return (s?.delivery_mode ?? 'bairros') as 'bairros' | 'mapa';
}

export function listZones(tx: Tx, storeId: string) {
  return tx<ZoneRow[]>`
    SELECT id, name, fee_cents, min_order_cents, eta_minutes, is_active, zone_kind, radius_m, polygon, color FROM delivery_areas
    WHERE store_id = ${storeId} AND archived_at IS NULL AND zone_kind <> 'bairro' ORDER BY position, name`;
}

/** Bairros ou zonas, conforme o jeito de cobrar a entrega que está valendo. */
export async function activeDeliveryAreas(tx: Tx, storeId: string) {
  return (await deliveryMode(tx, storeId)) === 'mapa' ? listZones(tx, storeId) : listAreas(tx, storeId);
}

/** Cria ou altera uma zona. Mudança de taxa fica na auditoria. */
export async function saveZone(tx: Tx, storeId: string, w: Who, d: ZoneInput) {
  const [store] = await tx`SELECT latitude FROM stores WHERE id = ${storeId} AND deleted_at IS NULL FOR UPDATE`;
  if (!store) throw new AppError('nao_encontrado', 'Loja não encontrada.');
  if (d.kind === 'raio' && store.latitude == null) throw new AppError('conflito', 'Para usar raio, marque antes a localização da loja no mapa (logo abaixo).');
  const clash = await tx`SELECT 1 FROM delivery_areas WHERE store_id = ${storeId} AND archived_at IS NULL AND lower(name) = lower(${d.name}) AND id IS DISTINCT FROM ${d.id ?? null}`;
  if (clash.length) throw new AppError('invalido', `Já existe um bairro ou zona chamado "${d.name}".`);
  const polygon = d.polygon ? tx.json(d.polygon) : null;
  let id = d.id;
  let before: number | null = null;
  if (id) {
    const [old] = await tx`SELECT fee_cents FROM delivery_areas WHERE id = ${id} AND store_id = ${storeId} AND archived_at IS NULL AND zone_kind <> 'bairro' FOR UPDATE`;
    if (!old) throw new AppError('nao_encontrado', 'Zona não encontrada.');
    before = old.fee_cents;
    if (!d.active) await ensureOtherActiveZone(tx, storeId, id);
    await tx`UPDATE delivery_areas SET name = ${d.name}, fee_cents = ${d.fee}, min_order_cents = ${d.minOrder}, eta_minutes = ${d.eta}, is_active = ${d.active},
      zone_kind = ${d.kind}, radius_m = ${d.radiusM}, polygon = ${polygon}, color = ${d.color} WHERE id = ${id}`;
  } else {
    const [{ n }] = await tx`SELECT count(*)::int AS n FROM delivery_areas WHERE store_id = ${storeId} AND archived_at IS NULL AND zone_kind <> 'bairro'`;
    if (n >= 50) throw new AppError('limite', 'Limite de 50 zonas.');
    const [z] = await tx`INSERT INTO delivery_areas (tenant_id, store_id, name, fee_cents, min_order_cents, eta_minutes, is_active, zone_kind, radius_m, polygon, color, position)
      VALUES (${w.tenantId}, ${storeId}, ${d.name}, ${d.fee}, ${d.minOrder}, ${d.eta}, ${d.active}, ${d.kind}, ${d.radiusM}, ${polygon}, ${d.color}, ${n + 1}) RETURNING id`;
    id = z.id as string;
  }
  await audit(tx, { tenantId: w.tenantId, actorUserId: w.userId, action: 'loja.zona_salva', targetType: 'delivery_area', targetId: id,
    metadata: { tipo: d.kind, taxa_antes: before, taxa: d.fee, ativa: d.active }, ip: w.ip });
  return id!;
}

/** No modo mapa com entrega ligada, não deixa ficar sem nenhuma zona ativa. */
async function ensureOtherActiveZone(tx: Tx, storeId: string, id: string) {
  const [s] = await tx`SELECT delivery_mode, accepts_delivery FROM stores WHERE id = ${storeId}`;
  if (s.delivery_mode !== 'mapa' || !s.accepts_delivery) return;
  const [{ n }] = await tx`SELECT count(*)::int AS n FROM delivery_areas WHERE store_id = ${storeId} AND archived_at IS NULL AND zone_kind <> 'bairro' AND is_active AND id <> ${id}`;
  if (n === 0) throw new AppError('conflito', 'Esta é a única zona ativa. Crie outra zona ou volte a cobrar por bairro antes.');
}

/** Apagar = arquivar (pedidos antigos guardam a cópia do nome e da taxa). */
export async function archiveZone(tx: Tx, storeId: string, w: Who, id: string) {
  await ensureOtherActiveZone(tx, storeId, id);
  const r = await tx`UPDATE delivery_areas SET archived_at = now() WHERE id = ${id} AND store_id = ${storeId} AND archived_at IS NULL AND zone_kind <> 'bairro'`;
  if (r.count === 0) throw new AppError('nao_encontrado', 'Zona não encontrada.');
  await audit(tx, { tenantId: w.tenantId, actorUserId: w.userId, action: 'loja.zona_apagada', targetType: 'delivery_area', targetId: id, ip: w.ip });
}

/** Troca o jeito de cobrar a entrega: lista de bairros ou zonas no mapa. */
/** Liga ou desliga a localização obrigatória do cliente nos pedidos de entrega. */
export async function setRequireLocation(tx: Tx, storeId: string, w: Who, required: boolean) {
  const r = await tx`UPDATE stores SET require_location = ${required} WHERE id = ${storeId} AND deleted_at IS NULL AND require_location <> ${required} RETURNING id`;
  if (r.length) await audit(tx, { tenantId: w.tenantId, actorUserId: w.userId, action: 'loja.localizacao_obrigatoria', targetType: 'store', targetId: storeId, metadata: { obrigatoria: required }, ip: w.ip });
}

export async function requireLocation(tx: Tx, storeId: string): Promise<boolean> {
  const [s] = await tx`SELECT require_location FROM stores WHERE id = ${storeId}`;
  return !!s?.require_location;
}

export async function setDeliveryMode(tx: Tx, storeId: string, w: Who, mode: 'bairros' | 'mapa') {
  const [s] = await tx`SELECT accepts_delivery FROM stores WHERE id = ${storeId} AND deleted_at IS NULL FOR UPDATE`;
  if (!s) throw new AppError('nao_encontrado', 'Loja não encontrada.');
  if (s.accepts_delivery) {
    if (mode === 'mapa' && (await listZones(tx, storeId)).every(z => !z.is_active)) throw new AppError('conflito', 'Crie pelo menos uma zona no mapa antes de ligar a cobrança por zona.');
    if (mode === 'bairros' && (await listAreas(tx, storeId)).every(a => !a.is_active)) throw new AppError('conflito', 'Cadastre pelo menos um bairro ativo antes de voltar para a lista de bairros.');
  }
  await tx`UPDATE stores SET delivery_mode = ${mode} WHERE id = ${storeId}`;
  await audit(tx, { tenantId: w.tenantId, actorUserId: w.userId, action: 'loja.modo_entrega', targetType: 'store', targetId: storeId, metadata: { modo: mode }, ip: w.ip });
}
