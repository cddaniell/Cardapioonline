import { describe, expect, it } from 'vitest';
import { isYes, parseLocationBody, locationBody } from '@/lib/whatsapp-order';

describe('SIM do cliente', () => {
  it('só um sim claro confirma', () => {
    for (const t of ['sim', 'Sim', 'SIM!', 's', 'sim, está certo', 'Sim pode mandar', 'confirmo', 'isso', 'tá certo', 'pedido_sim', 'Sim obrigado']) expect(isYes(t), t).toBe(true);
    for (const t of ['não', 'nao', 'sim mas sem cebola', 'sim, troca a coca', 'simples', 'pode ser', 'quero mais uma', 'sim mas muda o endereço', '', 'sim '.repeat(20)]) expect(isYes(t), t).toBe(false);
  });
  it('localização guardada e lida de volta', () => {
    expect(parseLocationBody(locationBody(-16.6869, -49.2648))).toEqual({ lat: -16.6869, lng: -49.2648 });
    expect(parseLocationBody('📍 Localização enviada (999,1)')).toBeNull();
    expect(parseLocationBody('oi')).toBeNull();
  });
});
