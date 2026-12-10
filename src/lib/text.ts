/** Texto para busca: minúsculo e sem acento ("Açaí" e "acai" viram a mesma coisa). */
export const fold = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR').trim();

/** Link do WhatsApp para um número brasileiro guardado só com dígitos (com ou sem o 55 na frente). */
export function whatsappLink(digits: string, text?: string) {
  const n = digits.replace(/\D/g, '');
  const full = n.length >= 12 && n.startsWith('55') ? n : `55${n}`;
  return `https://wa.me/${full}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}
