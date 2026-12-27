/**
 * Cores da loja com leitura garantida. A loja escolhe qualquer cor; a vitrine ajusta
 * o texto (branco ou quase preto) e, quando a cor vira texto sobre fundo branco,
 * escurece até atingir contraste 4,5:1 (WCAG AA).
 */
const hex = (c: string) => { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const toHex = (rgb: number[]) => '#' + rgb.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');

export function luminance(c: string) {
  const [r, g, b] = hex(c).map(v => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
export const DARK_TEXT = '#1c1917';
/** Texto que se lê sobre o fundo informado: branco ou quase preto, o de maior contraste. */
export const textOn = (bg: string) => (contrast(bg, '#ffffff') >= contrast(bg, DARK_TEXT) ? '#ffffff' : DARK_TEXT);
/** A mesma cor, escurecida até ser legível como texto sobre `bg` (padrão branco). */
/** Cor da loja clareada até ler bem sobre o fundo escuro do cardápio (grafite). */
export function readableOnDark(color: string, bg = '#242424', min = 4.5) {
  let rgb = hex(color);
  for (let i = 0; i < 40 && contrast(toHex(rgb), bg) < min; i++) rgb = rgb.map(v => v + (255 - v) * 0.12);
  return toHex(rgb);
}

export function readableOn(color: string, bg = '#ffffff', min = 4.5) {
  let rgb = hex(color);
  for (let i = 0; i < 40 && contrast(toHex(rgb), bg) < min; i++) rgb = rgb.map(v => v * 0.9);
  return toHex(rgb);
}
