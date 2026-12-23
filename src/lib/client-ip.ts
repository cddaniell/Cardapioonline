/**
 * IP do visitante para os limites de tentativas (login, pedidos, privacidade).
 *
 * O cabeçalho X-Forwarded-For é uma lista: o que o próprio visitante mandou (pode ser falso) vem
 * primeiro, e cada servidor do caminho (balanceador do Google etc.) acrescenta um endereço no fim.
 * Com TRUSTED_PROXY_HOPS = N (quantos endereços a hospedagem acrescenta), o IP real é o N-ésimo
 * de trás para frente, e um endereço inventado pelo visitante não muda nada.
 * Sem a variável, vale o primeiro da lista (desenvolvimento e testes).
 */
const IP = /^[0-9a-fA-F:.]{3,45}$/;

export function forwardedList(xff: string | null): string[] {
  return (xff ?? '').split(',').map(s => s.trim()).filter(Boolean).slice(-20);
}

export function pickClientIp(xff: string | null, realIp: string | null, hops: number): string | null {
  const list = forwardedList(xff);
  let ip: string | undefined;
  if (hops > 0) ip = list.length >= hops ? list[list.length - hops] : list[0];
  else ip = list[0];
  ip ||= realIp ?? undefined;
  return ip && IP.test(ip) ? ip : null;
}

export function proxyHops(env: Record<string, string | undefined> = process.env): number {
  const n = Number(env.TRUSTED_PROXY_HOPS);
  return Number.isInteger(n) && n >= 0 && n <= 5 ? n : 0;
}
