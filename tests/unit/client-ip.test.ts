import { describe, expect, it } from 'vitest';
import { pickClientIp, proxyHops } from '@/lib/client-ip';

describe('IP do visitante', () => {
  it('sem TRUSTED_PROXY_HOPS vale o primeiro da lista', () => {
    expect(pickClientIp('200.1.2.3, 35.191.0.1', null, 0)).toBe('200.1.2.3');
    expect(pickClientIp(null, '200.1.2.3', 0)).toBe('200.1.2.3');
  });
  it('com a hospedagem acrescentando 2 endereços, um IP inventado pelo visitante não passa', () => {
    expect(pickClientIp('200.1.2.3, 34.1.1.1', null, 2)).toBe('200.1.2.3');
    expect(pickClientIp('9.9.9.9, 200.1.2.3, 34.1.1.1', null, 2)).toBe('200.1.2.3');
    expect(pickClientIp('1.1.1.1, 9.9.9.9, 200.1.2.3, 34.1.1.1', null, 2)).toBe('200.1.2.3');
  });
  it('lixo no cabeçalho vira null', () => {
    expect(pickClientIp('<script>', null, 0)).toBeNull();
    expect(pickClientIp('', '', 1)).toBeNull();
  });
  it('TRUSTED_PROXY_HOPS só aceita 0 a 5', () => {
    expect(proxyHops({ TRUSTED_PROXY_HOPS: '2' })).toBe(2);
    expect(proxyHops({ TRUSTED_PROXY_HOPS: '99' })).toBe(0);
    expect(proxyHops({})).toBe(0);
  });
});
