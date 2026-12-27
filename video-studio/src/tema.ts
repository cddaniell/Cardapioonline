import { loadFont } from '@remotion/fonts';
import { Easing, interpolate, staticFile, useVideoConfig } from 'remotion';

/** Identidade oficial: docs/MARCA.md e src/lib/brand.ts do projeto. Não trocar sem autorização. */
export const COR = { laranja: '#FF641C', preto: '#101010', branco: '#FFFFFF', grafite: '#242424', fundo: '#0A0A0A', cinza: '#A8A29E', verde: '#059669', vermelho: '#EF4444' } as const;
export const TITULO = 'Sora', CORPO = 'Inter';
if (typeof window !== 'undefined') {
  loadFont({ family: TITULO, url: staticFile('fontes/sora-latin-wght-normal.woff2'), weight: '100 800' });
  loadFont({ family: CORPO, url: staticFile('fontes/inter-latin-wght-normal.woff2'), weight: '100 900' });
}

/** Tamanhos e áreas seguras (px livres de botões e textos do aplicativo). */
export const FORMATOS = {
  reels: { nome: 'Instagram Reels', w: 1080, h: 1920, topo: 220, base: 370, lado: 64, legenda: 830 },
  stories: { nome: 'Instagram Stories', w: 1080, h: 1920, topo: 260, base: 360, lado: 64, legenda: 900 },
  tiktok: { nome: 'TikTok', w: 1080, h: 1920, topo: 180, base: 410, lado: 64, legenda: 800 },
  shorts: { nome: 'YouTube Shorts', w: 1080, h: 1920, topo: 200, base: 410, lado: 64, legenda: 800 },
  feed: { nome: 'Instagram Feed', w: 1080, h: 1350, topo: 64, base: 70, lado: 60, legenda: 900 },
  quadrado: { nome: 'Instagram quadrado', w: 1080, h: 1080, topo: 50, base: 54, lado: 54, legenda: 900 },
  youtube: { nome: 'YouTube horizontal', w: 1920, h: 1080, topo: 60, base: 64, lado: 100, legenda: 1300 },
  '4k': { nome: 'Comercial em 4K', w: 3840, h: 2160, topo: 120, base: 128, lado: 200, legenda: 2600 },
} as const;
export type Formato = keyof typeof FORMATOS;

export interface Zona { x: number; y: number; w: number; h: number }
/** Medidas do quadro: u = unidade (1 em 1080 px), zonas de título, visual e legenda sem se cobrirem. */
export function useQuadro(formato: Formato) {
  const { width: w, height: h, fps } = useVideoConfig();
  const F = FORMATOS[formato], e = w / F.w, u = Math.min(w, h) / 1080;
  const topo = F.topo * e, base = F.base * e, lado = F.lado * e;
  const deitado = w > h * 1.2, compacto = !deitado && h < w * 1.5;
  const hl = (compacto ? 120 : 170) * u, ht = (deitado ? 560 : compacto ? 130 : 190) * u;
  const legenda: Zona = { x: (w - F.legenda * e) / 2, y: h - base - hl, w: F.legenda * e, h: hl };
  const titulo: Zona = deitado ? { x: lado, y: (h - ht) / 2 - 40 * u, w: w * 0.36, h: ht } : { x: lado, y: topo, w: w - 2 * lado, h: ht };
  const visual: Zona = deitado ? { x: w * 0.42, y: topo, w: w * 0.58 - lado, h: legenda.y - topo - 20 * u }
    : { x: lado, y: titulo.y + titulo.h + 16 * u, w: w - 2 * lado, h: legenda.y - titulo.y - titulo.h - 36 * u };
  return { w, h, u, fps, deitado, compacto, titulo, visual, legenda, topo, base, lado };
}
export type Quadro = ReturnType<typeof useQuadro>;

export const EASE = { saida: Easing.bezier(0.16, 1, 0.3, 1), suave: Easing.bezier(0.45, 0, 0.15, 1), entrada: Easing.bezier(0.6, 0, 0.9, 0.3), mola: Easing.bezier(0.34, 1.4, 0.44, 1) };
/** Interpola com limites. Tempo em segundos para a mesma animação valer em 30 e 60 FPS. */
export const vai = (t: number, ini: number, dur: number, de = 0, para = 1, ease: (n: number) => number = EASE.saida) =>
  interpolate(t, [ini, ini + dur], [de, para], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease });
export const alfa = (hex: string, a: number) => hex + Math.round(Math.min(1, Math.max(0, a)) * 255).toString(16).padStart(2, '0');
export const centro = (z: Zona): React.CSSProperties => ({ position: 'absolute', left: z.x, top: z.y, width: z.w, height: z.h, display: 'flex', alignItems: 'center', justifyContent: 'center' });
