import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import OpenAI from 'openai';
import * as z from 'zod/v4';
import { modelHasPrice, openAiCostMicroUsd, replyCostMicroUsd } from '@/lib/ai-cost';
import type { Provider } from '@/lib/central-ia/agents';

/** Adaptadores oficiais: Messages API da Anthropic e Responses API da OpenAI. As chaves só existem no servidor. */
type Env = Record<string, string | undefined>;
export const providerConfigured = (p: Provider, env: Env = process.env) =>
  ((p === 'anthropic' ? env.ANTHROPIC_API_KEY : env.OPENAI_API_KEY) ?? '').trim().length >= 20;

/** Modelos baratos para o dia a dia e capazes para estratégia. Só entra modelo com preço conhecido (limite de gasto). */
export function modelFor(p: Provider, advanced: boolean, env: Env = process.env): string {
  const [name, fallback] = p === 'anthropic'
    ? advanced ? ['CENTRAL_IA_CLAUDE_AVANCADO', 'claude-sonnet-5-6'] : ['CENTRAL_IA_CLAUDE_ECONOMICO', 'claude-haiku-5-5']
    : advanced ? ['CENTRAL_IA_OPENAI_AVANCADO', 'gpt-6.2-sol'] : ['CENTRAL_IA_OPENAI_ECONOMICO', 'gpt-6-luna'];
  const chosen = env[name]?.trim();
  return chosen && modelHasPrice(p, chosen) ? chosen : fallback;
}

export interface CallResult { data: unknown | null; tokens: number; costMicroUsd: number; model: string; problem: string | null }
export interface CallInput { provider: Provider; model: string; system: string; user: string; schema: z.ZodType; name: string }

const MAX_OUTPUT = 6000;
const TIMEOUT = 90_000;

/**
 * Uma chamada, sem repetição automática do SDK: quem repete é a fila, que confere o orçamento antes.
 * Recusa ou resposta cortada devolvem problem, com o custo que foi cobrado.
 */
export async function callModel(c: CallInput): Promise<CallResult> {
  return c.provider === 'anthropic' ? callClaude(c) : callOpenAi(c);
}

async function callClaude(c: CallInput): Promise<CallResult> {
  const client = new Anthropic({ timeout: TIMEOUT, maxRetries: 0 });
  const res = await client.beta.messages.create({
    model: c.model, max_tokens: MAX_OUTPUT,
    output_config: { effort: 'low', format: betaZodOutputFormat(c.schema as z.ZodObject) },
    system: c.system, messages: [{ role: 'user', content: c.user }],
  });
  const u = res.usage;
  const tokens = u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + u.output_tokens;
  const base = { tokens, costMicroUsd: replyCostMicroUsd(c.model, u) ?? 0, model: c.model };
  if (res.stop_reason === 'refusal') return { ...base, data: null, problem: 'O Claude recusou esta tarefa.' };
  if (res.stop_reason === 'max_tokens') return { ...base, data: null, problem: 'A resposta do Claude ficou longa demais e foi cortada.' };
  return { ...base, ...parse(c.schema, res.content.map(b => (b.type === 'text' ? b.text : '')).join('')) };
}

async function callOpenAi(c: CallInput): Promise<CallResult> {
  const client = new OpenAI({ timeout: TIMEOUT, maxRetries: 0 });
  const { $schema: _omit, ...schema } = z.toJSONSchema(c.schema) as Record<string, unknown>;
  const res = await client.responses.create({
    model: c.model, max_output_tokens: MAX_OUTPUT, store: false, reasoning: { effort: 'low' },
    instructions: c.system, input: c.user,
    text: { format: { type: 'json_schema', name: c.name, schema, strict: true } },
  });
  const u = res.usage;
  const base = {
    tokens: u ? u.input_tokens + u.output_tokens : 0, model: c.model,
    costMicroUsd: u ? openAiCostMicroUsd(c.model, { input: u.input_tokens, cached: u.input_tokens_details?.cached_tokens ?? 0, output: u.output_tokens }) ?? 0 : 0,
  };
  if (res.status !== 'completed') return { ...base, data: null, problem: 'A resposta da OpenAI não foi concluída.' };
  const refused = res.output.some(o => o.type === 'message' && o.content.some(p => p.type === 'refusal'));
  if (refused) return { ...base, data: null, problem: 'A OpenAI recusou esta tarefa.' };
  return { ...base, ...parse(c.schema, res.output_text) };
}

function parse(schema: z.ZodType, text: string): { data: unknown | null; problem: string | null } {
  try {
    const r = schema.safeParse(JSON.parse(text));
    return r.success ? { data: r.data, problem: null } : { data: null, problem: 'O modelo respondeu fora do formato combinado.' };
  } catch { return { data: null, problem: 'O modelo respondeu fora do formato combinado.' }; }
}
