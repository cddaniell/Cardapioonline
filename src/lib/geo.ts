import { z } from 'zod';

/** Ponto no mapa (graus decimais). Nulo quando não marcado. */
export const latLngSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
}).nullish().transform(v => v ? { lat: Math.round(v.lat * 1e6) / 1e6, lng: Math.round(v.lng * 1e6) / 1e6 } : null);

/** Link que abre o ponto no Google Maps (celular abre o app; funciona para o entregador). */
export function mapsLink(lat: number, lng: number) {
  return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
}

/** postgres.js devolve numeric como texto. */
export function toLatLng(lat: unknown, lng: unknown) {
  return lat == null || lng == null ? null : { lat: Number(lat), lng: Number(lng) };
}
