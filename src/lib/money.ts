/** Dinheiro sempre em centavos inteiros. Formatação só na borda (interface). */
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const formatCents = (cents: number) => brl.format(cents / 100);

/**
 * Converte o que a pessoa digitou ("12,50", "R$ 1.234,56", "12.5", "12") em centavos inteiros.
 * Devolve null se não for um valor válido. Nunca usa ponto flutuante no resultado.
 */
export function parseMoney(input: string): number | null {
  const s = input.replace(/R\$|\s/g, '').trim();
  if (!s) return null;
  let intPart: string, decPart = '';
  const m = s.match(/^(\d{1,3}(?:\.\d{3})+|\d+)(?:[,.](\d{1,2}))?$/);
  if (!m) return null;
  intPart = m[1].replace(/\./g, '');
  decPart = (m[2] ?? '').padEnd(2, '0');
  const cents = Number(intPart) * 100 + Number(decPart || '0');
  return Number.isSafeInteger(cents) ? cents : null;
}

/** Centavos para o campo de edição: 1250 → "12,50". */
export const centsToInput = (cents: number) => (cents / 100).toFixed(2).replace('.', ',');
