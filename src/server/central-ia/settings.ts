import 'server-only';
import * as z from 'zod';
import type { Tx } from '../db';
import { audit } from '../audit';
import { AppError } from '../errors';
import { agent, AGENTS } from '@/lib/central-ia/agents';

export interface Actor { userId: string; ip?: string | null }
export interface CentralSettings { paused: boolean; testMode: boolean; autonomy: 1 | 2 | 3 | 4; dailyMicroUsd: number; monthlyMicroUsd: number }

/** Começa segura: em teste, nível 1 e limites baixos. */
export const DEFAULTS: CentralSettings = { paused: false, testMode: true, autonomy: 1, dailyMicroUsd: 500_000, monthlyMicroUsd: 5_000_000 };
const KEY = 'central_ia';

export async function centralSettings(tx: Tx): Promise<CentralSettings> {
  const [row] = await tx`SELECT value FROM platform_settings WHERE key = ${KEY}`;
  return { ...DEFAULTS, ...((row?.value ?? {}) as Partial<CentralSettings>) };
}

const usd = z.string().trim().regex(/^\d{1,4}([.,]\d{1,2})?$/, 'Use um valor em dólar, ex.: 5,00.').transform(v => Math.round(Number(v.replace(',', '.')) * 1_000_000));
export const settingsSchema = z.object({
  mode: z.enum(['teste', 'real']),
  autonomy: z.enum(['1', '2', '3', '4']).transform(v => Number(v) as 1 | 2 | 3 | 4),
  daily: usd, monthly: usd,
}).refine(d => d.daily <= d.monthly, { path: ['daily'], message: 'O limite do dia não pode passar do limite do mês.' });

async function save(tx: Tx, a: Actor, next: CentralSettings, action: string, metadata: Record<string, unknown>) {
  await tx`INSERT INTO platform_settings (key, value, updated_by, updated_at) VALUES (${KEY}, ${tx.json(next as never)}, ${a.userId}, now())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`;
  await audit(tx, { actorUserId: a.userId, action, targetType: 'platform_settings', targetId: KEY, metadata, ip: a.ip });
}

export async function saveCentralSettings(tx: Tx, a: Actor, input: unknown) {
  const d = settingsSchema.parse(input);
  const cur = await centralSettings(tx);
  await save(tx, a, { ...cur, testMode: d.mode === 'teste', autonomy: d.autonomy, dailyMicroUsd: d.daily, monthlyMicroUsd: d.monthly },
    'central_ia.configurada', { modo: d.mode, nivel: d.autonomy, limiteDia: d.daily, limiteMes: d.monthly });
}

/** Botão de emergência: nenhuma etapa nova começa. Uma chamada já em andamento termina, mas não puxa a seguinte. */
export async function setPaused(tx: Tx, a: Actor, paused: boolean) {
  await save(tx, a, { ...(await centralSettings(tx)), paused }, paused ? 'central_ia.parada' : 'central_ia.retomada', {});
}

export async function setAgentEnabled(tx: Tx, a: Actor, key: string, enabled: boolean) {
  if (!agent(key)) throw new AppError('nao_encontrado', 'Agente não encontrado.');
  await tx`INSERT INTO ai_agents (key, enabled, updated_by) VALUES (${key}, ${enabled}, ${a.userId})
    ON CONFLICT (key) DO UPDATE SET enabled = EXCLUDED.enabled, updated_by = EXCLUDED.updated_by, updated_at = now()`;
  await audit(tx, { actorUserId: a.userId, action: enabled ? 'central_ia.agente_ativado' : 'central_ia.agente_pausado', targetType: 'ai_agent', targetId: key, ip: a.ip });
}

export async function disabledAgents(tx: Tx): Promise<Set<string>> {
  const rows = await tx<{ key: string }[]>`SELECT key FROM ai_agents WHERE NOT enabled`;
  return new Set(rows.map(r => r.key));
}

/** Gasto real (hoje e no mês, no fuso de São Paulo). */
export async function spent(tx: Tx): Promise<{ day: number; month: number }> {
  const [r] = await tx`
    SELECT coalesce(sum(cost_micro_usd) FILTER (WHERE created_at >= date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo'), 0)::text AS day,
           coalesce(sum(cost_micro_usd), 0)::text AS month
    FROM ai_agent_costs WHERE created_at >= date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo'`;
  return { day: Number(r.day), month: Number(r.month) };
}

export interface AgentStatus { key: string; enabled: boolean; current: string | null; last: { id: string; title: string; status: string; at: Date } | null; done: number; tokens: number; costMicroUsd: number }

/** Situação real de cada agente: tarefa agora, última entrega e custo do mês. */
export async function agentStatuses(tx: Tx): Promise<AgentStatus[]> {
  const [off, msgs, costs, running] = [
    await disabledAgents(tx),
    await tx<{ from_agent: string; id: string; title: string; status: string; at: Date; done: number }[]>`
      SELECT DISTINCT ON (m.from_agent) m.from_agent, t.id, t.title, t.status, m.created_at AS at,
             (count(*) OVER (PARTITION BY m.from_agent))::int AS done
      FROM ai_messages m JOIN ai_tasks t ON t.id = m.task_id ORDER BY m.from_agent, m.created_at DESC`,
    await tx<{ agent: string; tokens: string; cost: string }[]>`
      SELECT agent, sum(tokens)::text AS tokens, sum(cost_micro_usd)::text AS cost FROM ai_agent_costs
      WHERE created_at >= date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo' GROUP BY agent`,
    await tx<{ title: string; stage: string; agent: string }[]>`SELECT title, stage, agent FROM ai_tasks WHERE status = 'executando' AND locked_until > now()`,
  ];
  const { stageAgent } = await import('@/lib/central-ia/prompts');
  return AGENTS.map(x => {
    const m = msgs.find(r => r.from_agent === x.key), c = costs.find(r => r.agent === x.key);
    return {
      key: x.key, enabled: !off.has(x.key),
      current: running.find(r => stageAgent(r.stage as never, r.agent) === x.key)?.title ?? null,
      last: m ? { id: m.id, title: m.title, status: m.status, at: m.at } : null,
      done: m?.done ?? 0, tokens: Number(c?.tokens ?? 0), costMicroUsd: Number(c?.cost ?? 0),
    };
  });
}
