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
