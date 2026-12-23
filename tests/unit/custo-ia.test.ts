import { describe, expect, it } from 'vitest';
import { audioCostMicroUsd, formatUsd, replyCostMicroUsd } from '@/lib/ai-cost';
import { billedSeconds } from '@/server/whatsapp/transcribe';

describe('custo da IA e dos áudios', () => {
  it('resposta do Haiku com o resumo da loja em cache sai por frações de centavo', () => {
    // 3.500 tokens lidos do cache, 400 novos, 300 de saída
    const micro = replyCostMicroUsd('claude-haiku-5-5', { input_tokens: 400, output_tokens: 300, cache_read_input_tokens: 3500, cache_creation_input_tokens: 0 });
    expect(micro).toBe(225); // US$ 0,000225
    // primeira mensagem depois de 5 min parada: grava o cache (1,25x)
    expect(replyCostMicroUsd('claude-haiku-5-5', { input_tokens: 400, output_tokens: 300, cache_creation_input_tokens: 3500 })).toBe(628);
  });

  it('modelo sem preço conhecido não inventa custo', () => {
    expect(replyCostMicroUsd('modelo-novo', { input_tokens: 1, output_tokens: 1 })).toBeNull();
  });

  it('áudio: US$ 0,016 por minuto, cobrado por segundo', () => {
    expect(audioCostMicroUsd(60)).toBe(16000);
    expect(audioCostMicroUsd(15)).toBe(4000);
    expect(billedSeconds('15.500s', 0)).toBe(16);
    expect(billedSeconds(undefined, 30000)).toBe(15);
    expect(billedSeconds('', 10)).toBe(1);
  });

  it('mostra em dólar no formato brasileiro', () => {
    expect(formatUsd(225)).toBe('US$ 0,0002');
    expect(formatUsd(4_200_000)).toBe('US$ 4,20');
  });
});
