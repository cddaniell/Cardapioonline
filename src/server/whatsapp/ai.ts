import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import * as z from 'zod/v4';
import { AI_DAILY_LIMIT_DEFAULT, systemPrompt, type AiAnswer } from '@/lib/whatsapp-ai';

/**
 * Respostas do robô do WhatsApp escritas pela IA (Claude, da Anthropic).
 * Liga sozinho quando ANTHROPIC_API_KEY existe no servidor; cada loja ainda escolhe se usa.
 * Vai para a IA só o texto da conversa e os dados públicos da loja: nunca o telefone
 * nem o nome do cliente. Qualquer falha devolve null e o robô de botões responde no lugar.
 */

type Env = Record<string, string | undefined>;

export function aiConfigured(env: Env = process.env): boolean {
  return (env.ANTHROPIC_API_KEY ?? '').trim().length >= 20;
}
export const aiModel = (env: Env = process.env) => env.WHATSAPP_AI_MODEL?.trim() || 'claude-opus-5-5';
export function aiDailyLimit(env: Env = process.env): number {
  const n = Number(env.WHATSAPP_AI_DAILY_LIMIT);
  return Number.isInteger(n) && n >= 0 ? n : AI_DAILY_LIMIT_DEFAULT;
}

const Answer = z.object({
  resposta: z.string().describe('Mensagem para o cliente, curta, em português do Brasil.'),
  acao: z.enum(['responder', 'cardapio', 'atendente']),
});

/** Pede a resposta à IA. Devolve null em recusa, falha ou resposta vazia. */
export async function askAi(brief: string, turns: { role: 'user' | 'assistant'; content: string }[]): Promise<AiAnswer | null> {
  if (!aiConfigured() || !turns.length) return null;
  const client = new Anthropic({ timeout: 15_000, maxRetries: 1 });
  const res = await client.beta.messages.parse({
    model: aiModel(),
    max_tokens: 2000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: betaZodOutputFormat(Answer) },
    system: [
      { type: 'text', text: systemPrompt() },
      { type: 'text', text: `Resumo da loja (dados oficiais):\n\n${brief}`, cache_control: { type: 'ephemeral' } },
    ],
    messages: turns,
  });
  if (res.stop_reason === 'refusal' || res.stop_reason === 'max_tokens') return null;
  const out = res.parsed_output;
  if (!out || !out.resposta.trim()) return null;
  return out;
}
