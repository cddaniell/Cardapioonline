/**
 * Custo da IA e dos áudios, pelos preços oficiais (dezembro de 2026). Confira antes de usar para cobrar:
 * Anthropic: platform.claude.com/docs/en/about-claude/pricing · Google: cloud.google.com/speech-to-text/pricing
 */

/** US$ por 1 milhão de tokens (prompts de até 100 mil tokens). */
const MODEL_PRICES: Record<string, { input: number; output: number }> = {
  'claude-haiku-5-5': { input: 0.10, output: 0.50 },
  'claude-sonnet-5-6': { input: 2, output: 10 },
  'claude-sonnet-5-5': { input: 2, output: 10 },
  'claude-opus-5-6': { input: 4, output: 20 },
  'claude-opus-5-5': { input: 4, output: 20 },
};
/** Speech-to-Text v2, reconhecimento padrão: US$ 0,016 por minuto, cobrado por segundo. */
export const SPEECH_USD_PER_MINUTE = 0.016;

export interface TokenUsage {
  input_tokens: number; output_tokens: number;
  cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null;
}

/** Custo de uma resposta em milionésimos de dólar (tokens × US$/milhão = micro-dólares). null: modelo sem preço conhecido. */
export function replyCostMicroUsd(model: string, u: TokenUsage): number | null {
  const p = MODEL_PRICES[model];
  if (!p) return null;
  const read = u.cache_read_input_tokens ?? 0;
  const write = u.cache_creation_input_tokens ?? 0;
  // Haiku 5.5 acima de 100 mil tokens de entrada: preço 5 vezes maior (não acontece com o resumo da loja).
  const big = model === 'claude-haiku-5-5' && u.input_tokens + read + write > 100_000 ? 5 : 1;
  const cost = (u.input_tokens * p.input + read * p.input * 0.1 + write * p.input * 1.25) * big + u.output_tokens * p.output * big;
  return Math.round(cost);
}

export function audioCostMicroUsd(seconds: number): number {
  return Math.round((seconds * SPEECH_USD_PER_MINUTE * 1_000_000) / 60);
}

/** "US$ 0,46" a partir de milionésimos de dólar. */
export function formatUsd(micro: number): string {
  const usd = micro / 1_000_000;
  return `US$ ${usd.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: usd < 1 ? 4 : 2 })}`;
}

/** OpenAI, US$ por 1 milhão de tokens (developers.openai.com/api/docs/pricing, 24/12/2026, contexto curto). */
const OPENAI_PRICES: Record<string, { input: number; cached: number; output: number }> = {
  'gpt-6-luna': { input: 0.10, cached: 0.01, output: 0.50 },
  'gpt-6.1-terra': { input: 1, cached: 0.05, output: 5 },
  'gpt-6.2-sol': { input: 2, cached: 0.10, output: 10 },
  'gpt-6.3-astra': { input: 8, cached: 0.40, output: 40 },
};
/** `input` já inclui os tokens em cache, como a OpenAI informa. */
export function openAiCostMicroUsd(model: string, u: { input: number; cached: number; output: number }): number | null {
  const p = OPENAI_PRICES[model];
  return p ? Math.round((u.input - u.cached) * p.input + u.cached * p.cached + u.output * p.output) : null;
}
export const modelHasPrice = (provider: 'anthropic' | 'openai', model: string) => model in (provider === 'anthropic' ? MODEL_PRICES : OPENAI_PRICES);
