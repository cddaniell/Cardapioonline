/** CPF com dígitos verificadores válidos (só números; repetidos como 111.111.111-11 são recusados). */
export function isValidCpf(value: string) {
  const d = value.replace(/\D/g, '');
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const digit = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(d[i]) * (len + 1 - i);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return digit(9) === Number(d[9]) && digit(10) === Number(d[10]);
}

/** "12345678909" → "123.456.789-09". */
export const formatCpf = (d: string) => d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');

/** Minutos que o cliente tem para pagar o Pix online antes de o pedido ser cancelado. */
export const PIX_MINUTES = 30;

/** CNPJ com dígitos verificadores válidos (só números; repetidos são recusados). */
export function isValidCnpj(value: string) {
  const d = value.replace(/\D/g, '');
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const digit = (len: number) => {
    const weights = len === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const sum = weights.reduce((s, w, i) => s + Number(d[i]) * w, 0);
    const r = sum % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return digit(12) === Number(d[12]) && digit(13) === Number(d[13]);
}

/** CPF ou CNPJ válido (só os números). */
export const isValidDocument = (value: string) => isValidCpf(value) || isValidCnpj(value);

/** "12345678000195" → "12.345.678/0001-95"; CPF → "123.456.789-09". */
export function formatDocument(d: string) {
  return d.length === 14 ? d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : formatCpf(d);
}
