/**
 * Zonas de entrega no mapa. Funções puras, usadas no celular (prévia) e no servidor (o que vale).
 * - raio: círculo a partir da localização da loja;
 * - poligono: área desenhada pela loja ([lat, lng] em cada ponto).
 * Se o endereço cair em mais de uma zona, vale a MENOR (a mais específica, ex.: o centro dentro do anel).
 */
export interface Point { lat: number; lng: number }
export type ZoneShape = { kind: 'raio'; radiusM: number } | { kind: 'poligono'; polygon: [number, number][] };

const R = 6_371_000; // raio médio da Terra em metros
const rad = (d: number) => (d * Math.PI) / 180;

/** Distância em metros entre dois pontos (fórmula de Haversine). */
export function distanceM(a: Point, b: Point): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Ponto dentro do polígono (raio cruzando as bordas). Bom para áreas do tamanho de uma cidade. */
export function pointInPolygon(p: Point, poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [yi, xi] = poly[i];
    const [yj, xj] = poly[j];
    if ((yi > p.lat) !== (yj > p.lat) && p.lng < ((xj - xi) * (p.lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Área aproximada em m² (projeção local), só para escolher a zona mais específica. */
export function areaM2(z: ZoneShape): number {
  if (z.kind === 'raio') return Math.PI * z.radiusM ** 2;
  const lat0 = rad(z.polygon.reduce((s, [la]) => s + la, 0) / z.polygon.length);
  const xy = z.polygon.map(([la, lo]) => [rad(lo) * R * Math.cos(lat0), rad(la) * R]);
  let s = 0;
  for (let i = 0, j = xy.length - 1; i < xy.length; j = i++) s += (xy[j][0] + xy[i][0]) * (xy[j][1] - xy[i][1]);
  return Math.abs(s / 2);
}

export function zoneContains(z: ZoneShape, p: Point, store: Point | null): boolean {
  if (z.kind === 'raio') return !!store && distanceM(store, p) <= z.radiusM;
  return pointInPolygon(p, z.polygon);
}

/** Zona que atende o ponto (a menor que o contém) ou null se estiver fora de todas. */
export function findZone<T extends { zone: ZoneShape | null }>(areas: T[], p: Point, store: Point | null): T | null {
  let best: T | null = null;
  let bestArea = Infinity;
  for (const a of areas) {
    if (!a.zone || !zoneContains(a.zone, p, store)) continue;
    const s = areaM2(a.zone);
    if (s < bestArea) { best = a; bestArea = s; }
  }
  return best;
}

/** Cores das zonas no mapa (a loja pode trocar). */
export const ZONE_COLORS = ['#2563eb', '#16a34a', '#d97706', '#dc2626', '#7c3aed', '#0891b2', '#db2777', '#4b5563'] as const;
