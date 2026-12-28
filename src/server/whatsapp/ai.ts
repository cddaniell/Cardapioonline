import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import * as z from 'zod/v4';
import { AI_DAILY_LIMIT_DEFAULT, systemPrompt, type AiAnswer } from '@/lib/whatsapp-ai';
import { replyCostMicroUsd } from '@/lib/ai-cost';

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
/** Padrão: o modelo mais barato (Claude Haiku 5.5). Troque com WHATSAPP_AI_MODEL. */
export const aiModel = (env: Env = process.env) => env.WHATSAPP_AI_MODEL?.trim() || 'claude-haiku-5-5';
/** Modelos com troca automática de modelo em caso de recusa (o Haiku não tem). */
export const hasServerFallback = (model: string) => /^claude-(opus-5|sonnet-5-5|fable-5)/.test(model);
export function aiDailyLimit(env: Env = process.env): number {
  return aiEnvCap(env) ?? AI_DAILY_LIMIT_DEFAULT;
}
/**
 * Teto opcional definido no servidor (WHATSAPP_AI_DAILY_LIMIT). O limite de cada loja vem do plano
 * (Essencial 100 respostas por dia; Pro e Premium sem limite); o teto só reduz, nunca aumenta.
 */
export function aiEnvCap(env: Env = process.env): number | null {
  if (env.WHATSAPP_AI_DAILY_LIMIT === undefined || env.WHATSAPP_AI_DAILY_LIMIT.trim() === '') return null;
  const n = Number(env.WHATSAPP_AI_DAILY_LIMIT);
  return Number.isInteger(n) && n >= 0 ? n : null;
}

const Item = z.object({
  produto: z.string().describe('Código do produto, ex.: P3'),
  tamanho: z.string().nullable().describe('Código do tamanho, ex.: T2; null se o produto não tem tamanhos'),
  sabores: z.array(z.string()).nullable().describe('Pizza com mais de um sabor: códigos das outras pizzas da mesma categoria'),
  adicionais: z.array(z.string()).nullable().describe('Códigos dos adicionais, ex.: G1.2'),
  quantidade: z.number().int(),
  observacao: z.string().nullable().describe('Ex.: sem cebola'),
});
const Draft = z.object({
  itens: z.array(Item),
  tipo: z.enum(['entrega', 'retirada']),
  bairro: z.string().nullable().describe('Código do bairro, ex.: B2 (só entrega por bairros)'),
  rua: z.string().nullable(), numero: z.string().nullable(), complemento: z.string().nullable(), referencia: z.string().nullable(),
  pagamento: z.enum(['dinheiro', 'cartao', 'pix']),
  troco: z.string().nullable().describe('Troco para quanto, em reais; null se não precisa'),
  nome: z.string().nullable().describe('Nome do cliente para o pedido'),
});
const Answer = z.object({
  resposta: z.string().describe('Mensagem para o cliente, curta, em português do Brasil. Com acao "pedido", uma frase curta (o resumo é montado pelo sistema).'),
  acao: z.enum(['responder', 'cardapio', 'atendente', 'pedido']),
  pedido: Draft.nullable().optional().describe('Preencha só com acao "pedido", quando já souber todos os itens, entrega ou retirada, endereço, pagamento e nome.'),
});

export interface AiSpend { tokens: number; costMicroUsd: number }

/**
 * Pede a resposta à IA. Devolve null em recusa, falha ou resposta vazia.
 * onSpend recebe o custo de toda chamada que a Anthropic cobrou (também as recusadas).
 */
export async function askAi(
  brief: string, customer: string, turns: { role: 'user' | 'assistant'; content: string }[], onSpend?: (s: AiSpend) => void, catalog?: string | null,
): Promise<AiAnswer | null> {
  if (!aiConfigured() || !turns.length) return null;
  const client = new Anthropic({ timeout: 15_000, maxRetries: 1 });
  const model = aiModel();
  const res = await client.beta.messages.parse({
    model,
    max_tokens: 2000,
    ...(hasServerFallback(model) ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
    output_config: { effort: 'low', format: betaZodOutputFormat(Answer) },
    system: [
      { type: 'text', text: systemPrompt(!!catalog) },
      // Instruções + resumo da loja (+ cardápio com códigos): iguais para todos os clientes, ficam em cache (leitura a 1/10 do preço).
      { type: 'text', text: `Resumo da loja (dados oficiais):\n\n${brief}${catalog ? `\n\n${catalog}` : ''}`, cache_control: { type: 'ephemeral' } },
      { type: 'text', text: customer },
    ],
    messages: turns,
  });
  const u = res.usage;
  if (u && onSpend) {
    const cost = replyCostMicroUsd(res.model || model, u);
    const tokens = u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + u.output_tokens;
    if (cost !== null) onSpend({ tokens, costMicroUsd: cost });
  }
  if (res.stop_reason === 'refusal' || res.stop_reason === 'max_tokens') return null;
  const out = res.parsed_output;
  if (!out) return null;
  if (out.acao === 'pedido' && !(catalog && out.pedido)) return out.resposta.trim() ? { resposta: out.resposta, acao: 'responder' } : null;
  if (!out.resposta.trim() && out.acao !== 'pedido') return null;
  return { resposta: out.resposta, acao: out.acao, ...(out.acao === 'pedido' && out.pedido ? { pedido: out.pedido } : {}) };
}
