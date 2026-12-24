import 'server-only';
import { randomUUID } from 'node:crypto';
import * as z from 'zod';
import { withPlatform, type Tx } from '../db';
import { audit } from '../audit';
import { AppError } from '../errors';
import { scrub } from '../monitoring';
import { appUrl } from '../mailer';
import { agent, agentsFor, KIND_KEYS, KINDS, type TaskKind } from '@/lib/central-ia/agents';
import { factProblems } from '@/lib/central-ia/checks';
import { clampScore, MAX_ROUNDS, PASS_SCORE, stageAgent, stageSchema, systemFor, userFor, type Audit, type Critique, type Delivery, type Stage } from '@/lib/central-ia/prompts';
import { callModel, modelFor, providerConfigured, type CallResult } from './providers';
import { simulate } from './simulate';
import { contextFor, officialFacts, redact, saveKnowledge } from './knowledge';
import { centralSettings, disabledAgents, spent, type Actor } from './settings';
import { postFromTask } from './calendar';

export type TaskStatus = 'fila' | 'executando' | 'bloqueada' | 'aguardando_aprovacao' | 'aprovada' | 'rejeitada' | 'falhou' | 'cancelada';
export interface Task {
  id: string; kind: TaskKind; title: string; objective: string; priority: number; agent: string; requested_by_agent: string; due_on: string | null;
  status: TaskStatus; stage: Stage | 'fim'; round: number; is_test: boolean; result: Delivery | null; audit_result: (Audit & { alertas: string[] }) | null; score: number | null;
  attempts: number; last_error: string | null; lead_id: string | null; decided_at: Date | null; decision_note: string | null; created_at: Date; updated_at: Date;
}
export interface HubMessage { id: string; task_id: string; round: number; stage: Stage; from_agent: string; to_agent: string; provider: string; model: string; content: Delivery | Critique | Audit; created_at: Date }

const LOCK_MINUTES = 3;
const MAX_ATTEMPTS = 3;

export const taskSchema = z.object({
  kind: z.enum(KIND_KEYS),
  title: z.string().trim().min(3, 'Dê um título.').max(160),
  objective: z.string().trim().min(3, 'Explique o que você quer.').max(4000),
  agent: z.string().trim().optional(),
  priority: z.enum(['1', '2', '3']).default('2').transform(Number),
  dueOn: z.union([z.literal(''), z.iso.date('Data inválida.')]).optional(),
  leadId: z.union([z.literal(''), z.uuid()]).optional(),
});

export async function createTask(tx: Tx, a: Actor | null, input: unknown, opts: { dedupeKey?: string } = {}): Promise<string | null> {
  const d = taskSchema.parse(input);
  const who = d.agent || KINDS[d.kind].agent;
  if (!agentsFor(d.kind).includes(who)) throw new AppError('invalido', 'Este agente não faz esse tipo de tarefa.');
  if (d.kind === 'abordagem') {
    const [lead] = d.leadId ? await tx`SELECT consent_at, opted_out_at FROM sales_leads WHERE id = ${d.leadId}` : [];
    if (!lead) throw new AppError('invalido', 'Escolha o interessado na tela Comercial.');
    if (!lead.consent_at || lead.opted_out_at) throw new AppError('proibido', 'Esta pessoa não autorizou contato. A mensagem não pode ser preparada.');
  }
  const { testMode } = await centralSettings(tx);
  const [r] = await tx<{ id: string }[]>`
    INSERT INTO ai_tasks (kind, title, objective, priority, requested_by_agent, agent, due_on, is_test, dedupe_key, lead_id, created_by)
    VALUES (${d.kind}, ${redact(d.title)}, ${redact(d.objective)}, ${d.priority}, 'diretor-geral', ${who}, ${d.dueOn || null}, ${testMode},
            ${opts.dedupeKey ?? null}, ${d.leadId || null}, ${a?.userId ?? null})
    ON CONFLICT (dedupe_key) DO NOTHING RETURNING id`;
  if (r) await audit(tx, { actorUserId: a?.userId, action: 'central_ia.tarefa_criada', targetType: 'ai_task', targetId: r.id, metadata: { tipo: d.kind, agente: who, teste: testMode }, ip: a?.ip });
  return r?.id ?? null;
}

type Idle = 'pausada' | 'ocupada' | 'vazia' | 'limite';
interface Job { task: Task; stage: Stage; token: string; previous: HubMessage[]; context: string; lead: string | null }

/** Tira uma etapa da fila. Uma por vez em toda a plataforma: assim o limite de gasto vale mesmo com vários servidores. */
async function claim(facts: string, onlyTask?: string): Promise<Job | Idle> {
  return withPlatform(async tx => {
    await tx`SELECT pg_advisory_xact_lock(hashtext('central_ia'))`;
    const s = await centralSettings(tx);
    if (s.paused) return 'pausada';
    const [busy] = await tx`SELECT 1 FROM ai_tasks WHERE status = 'executando' AND locked_until > now() LIMIT 1`;
    if (busy) return 'ocupada';
    // Etapa interrompida (servidor reiniciou) volta sozinha quando o prazo vence.
    const rows = await tx<Task[]>`
      SELECT * FROM ai_tasks WHERE (status = 'fila' AND available_at <= now() OR status = 'executando' AND locked_until <= now())
        AND (${onlyTask ?? null}::uuid IS NULL OR id = ${onlyTask ?? null}) ORDER BY priority, created_at LIMIT 50`;
    if (!rows.length) return 'vazia';
    const off = await disabledAgents(tx);
    const cost = await spent(tx);
    const over = cost.day >= s.dailyMicroUsd || cost.month >= s.monthlyMicroUsd;
    let limited = false;
    for (const task of rows) {
      const stage = task.stage as Stage;
      const who = agent(stageAgent(stage, task.agent));
      if (!who || off.has(who.key)) continue;
      if (task.attempts >= MAX_ATTEMPTS) {
        await tx`UPDATE ai_tasks SET status = 'falhou', locked_until = NULL, last_error = coalesce(last_error, 'A etapa foi interrompida três vezes.'), updated_at = now() WHERE id = ${task.id}`;
        continue;
      }
      if (!task.is_test) {
        if (over) { limited = true; continue; }
        if (!providerConfigured(who.provider)) {
          await tx`UPDATE ai_tasks SET status = 'bloqueada', last_error = ${`Falta ligar a chave da ${who.provider === 'openai' ? 'OpenAI' : 'Anthropic'} no servidor.`}, updated_at = now() WHERE id = ${task.id}`;
          continue;
        }
      }
      const token = randomUUID();
      await tx`UPDATE ai_tasks SET status = 'executando', attempts = attempts + 1, lock_token = ${token}, locked_until = now() + ${`${LOCK_MINUTES} minutes`}::interval, updated_at = now() WHERE id = ${task.id}`;
      const previous = await tx<HubMessage[]>`SELECT * FROM ai_messages WHERE task_id = ${task.id} ORDER BY id`;
      const [lead] = task.lead_id ? await tx`SELECT business, segment, city, stage FROM sales_leads WHERE id = ${task.lead_id} AND consent_at IS NOT NULL AND opted_out_at IS NULL` : [];
      if (task.kind === 'abordagem' && !lead) {
        await tx`UPDATE ai_tasks SET status = 'cancelada', locked_until = NULL, last_error = 'A pessoa pediu para não receber contato.' WHERE id = ${task.id}`;
        continue;
      }
      return {
        task, stage, token, previous, lead: lead ? redact(JSON.stringify(lead)) : null,
        context: await contextFor(tx, `${task.title} ${task.objective}`, KINDS[task.kind].internal, facts),
      };
    }
    return limited ? 'limite' : 'vazia';
  });
}

const last = (m: HubMessage[], ...stages: Stage[]) => m.filter(x => stages.includes(x.stage)).at(-1)?.content;

/** Só o que cada um precisa ler, para gastar poucos tokens. */
function reading(j: Job): { label: string; value: unknown }[] {
  const out: { label: string; value: unknown }[] = j.lead ? [{ label: 'interessado', value: j.lead }] : [];
  const draft = last(j.previous, 'proposta', 'consolidacao');
  if (j.stage !== 'proposta') out.push({ label: j.stage === 'auditoria' ? 'versao_final' : 'proposta', value: draft });
  if (j.stage === 'consolidacao') out.push({ label: 'critica', value: last(j.previous, 'critica') });
  return out;
}

export interface StepResult { idle?: Idle; taskId?: string; ok?: boolean }

export async function runStep(onlyTask?: string): Promise<StepResult> {
  const facts = await officialFacts();
  const job = await claim(facts, onlyTask);
  if (typeof job === 'string') return { idle: job };
  const { task, stage } = job;
  const who = agent(stageAgent(stage, task.agent))!;
  const model = task.is_test ? 'simulacao' : modelFor(who.provider, KINDS[task.kind].advanced && stage !== 'auditoria');
  let res: CallResult | null = null, problem = '', retry = true;
  try {
    res = task.is_test ? simulate(stage, task, job.previous) : await callModel({
      provider: who.provider, model, name: stage, schema: stageSchema(stage),
      system: systemFor(who, stage, task.kind),
      user: userFor({ kind: task.kind, title: task.title, objective: task.objective, agent: task.agent, dueOn: task.due_on }, job.context, reading(job)),
    });
    problem = res.problem ?? '';
  } catch (e) {
    const status = (e as { status?: number }).status;
    // Chave errada, sem saldo ou pedido inválido não melhora repetindo.
    retry = !status || status === 408 || status === 409 || status === 429 || status >= 500;
    problem = status === 401 || status === 403 ? `A ${who.provider === 'openai' ? 'OpenAI' : 'Anthropic'} recusou a chave de acesso.` : `Falha ao falar com a ${who.provider === 'openai' ? 'OpenAI' : 'Anthropic'}: ${scrub(e instanceof Error ? e.message : 'erro')}`.slice(0, 300);
  }
  const ok = await finish(job, who.key, who.provider, model, res, problem, retry);
  return { taskId: task.id, ok };
}

async function finish(j: Job, who: string, provider: string, model: string, res: CallResult | null, problem: string, retry: boolean): Promise<boolean> {
  return withPlatform(async tx => {
    const { task, stage } = j;
    if (res && !task.is_test) {
      await tx`INSERT INTO ai_agent_costs (task_id, agent, provider, model, tokens, cost_micro_usd) VALUES (${task.id}, ${who}, ${provider}, ${model}, ${res.tokens}, ${res.costMicroUsd})`;
    }
    const [mine] = await tx<Task[]>`SELECT * FROM ai_tasks WHERE id = ${task.id} AND lock_token = ${j.token} AND status = 'executando' FOR UPDATE`;
    if (!mine) return false; // cancelada ou retomada por outro: o custo fica, a resposta não entra
    if (!res?.data) {
      const again = retry && mine.attempts < MAX_ATTEMPTS;
      await tx`UPDATE ai_tasks SET status = ${again ? 'fila' : 'falhou'}, locked_until = NULL, lock_token = NULL, last_error = ${problem || 'Sem resposta do modelo.'},
        available_at = now() + ${`${mine.attempts * mine.attempts} minutes`}::interval, updated_at = now() WHERE id = ${task.id}`;
      return false;
    }
    const to = { proposta: 'diretor-inteligencia', critica: 'diretor-geral', consolidacao: 'auditor', auditoria: 'diretor-geral' }[stage];
    await tx`INSERT INTO ai_messages (task_id, round, stage, from_agent, to_agent, provider, model, content)
      VALUES (${task.id}, ${task.round}, ${stage}, ${who}, ${to}, ${task.is_test ? 'simulado' : provider}, ${model}, ${tx.json(res.data as never)})
      ON CONFLICT (task_id, round, stage) DO NOTHING`;
    const go = (next: Stage, round = task.round) => tx`
      UPDATE ai_tasks SET stage = ${next}, round = ${round}, status = 'fila', attempts = 0, available_at = now(), locked_until = NULL, lock_token = NULL, last_error = NULL, updated_at = now() WHERE id = ${task.id}`;
    if (stage === 'proposta') await go('critica');
    else if (stage === 'critica') await go('consolidacao');
    else if (stage === 'consolidacao') {
      const score = clampScore((last(j.previous, 'critica') as Critique).nota);
      if (score < PASS_SCORE && task.round < MAX_ROUNDS) await go('critica', task.round + 1);
      else await go('auditoria');
    } else await conclude(tx, j, res.data as Audit);
    return true;
  });
}

/** Desempate objetivo: vale a menor nota entre o revisor e o auditor, e a conferência por código pode reprovar as duas. */
async function conclude(tx: Tx, j: Job, a: Audit) {
  const final = last(j.previous, 'proposta', 'consolidacao') as Delivery;
  const alertas = problemsIn(final);
  const score = Math.min(clampScore(a.nota), clampScore((last(j.previous, 'critica') as Critique).nota));
  const approved = a.aprovado && !alertas.length && score >= PASS_SCORE;
  const { autonomy } = await centralSettings(tx);
  const auto = approved && KINDS[j.task.kind].internal && autonomy >= 2 && !j.task.is_test;
  await tx`UPDATE ai_tasks SET stage = 'fim', status = ${auto ? 'aprovada' : 'aguardando_aprovacao'}, result = ${tx.json(final as never)},
    audit_result = ${tx.json({ ...a, aprovado: approved, alertas } as never)}, score = ${score}, attempts = 0, locked_until = NULL, lock_token = NULL, last_error = NULL,
    decided_at = ${auto ? new Date() : null}, decision_note = ${auto ? `Análise interna concluída sozinha (nível ${autonomy}).` : null}, updated_at = now() WHERE id = ${j.task.id}`;
}

export function problemsIn(d: Pick<Delivery, 'titulo' | 'entrega' | 'producao' | 'chamada'>): string[] {
  return factProblems([d.titulo, d.entrega, d.producao, d.chamada].join('\n'), [new URL(appUrl()).host]);
}

export const decisionSchema = z.object({
  decision: z.enum(['aprovar', 'rejeitar']),
  text: z.string().trim().max(6000, 'Use até 6.000 caracteres.').optional(),
  note: z.string().trim().max(500, 'Use até 500 caracteres.').optional(),
  remember: z.literal('on').optional(),
  checked: z.literal('on').optional(),
});

export async function decideTask(tx: Tx, a: Actor, id: string, input: unknown) {
  const d = decisionSchema.parse(input);
  const [t] = await tx<Task[]>`SELECT * FROM ai_tasks WHERE id = ${id} FOR UPDATE`;
  if (!t) throw new AppError('nao_encontrado', 'Tarefa não encontrada.');
  if (t.status !== 'aguardando_aprovacao' || !t.result) throw new AppError('conflito', 'Esta tarefa não está esperando aprovação.');
  if (d.decision === 'rejeitar' && !d.note) throw new AppError('invalido', 'Escreva o motivo: a equipe usa isso para melhorar.');
  const result = d.decision === 'aprovar' && d.text ? { ...t.result, entrega: d.text } : t.result;
  if (d.decision === 'aprovar') {
    const p = problemsIn(result);
    if (p.length && !d.checked) throw new AppError('invalido', `Corrija antes de aprovar, ou marque que você conferiu: ${p.join(' ')}`);
  }
  await tx`UPDATE ai_tasks SET status = ${d.decision === 'aprovar' ? 'aprovada' : 'rejeitada'}, result = ${tx.json(result as never)}, decided_by = ${a.userId}, decided_at = now(), decision_note = ${d.note || null}, updated_at = now() WHERE id = ${id}`;
  // Simulação nunca vira post nem aprendizado.
  if (!t.is_test) {
    if (d.decision === 'aprovar' && t.kind === 'post') await postFromTask(tx, a, { ...t, result });
    if (d.remember && d.note) await saveKnowledge(tx, a, { category: 'preferencia', title: `${d.decision === 'aprovar' ? 'Aprovado' : 'Rejeitado'}: ${t.title}`.slice(0, 160), body: d.note });
  }
  await audit(tx, { actorUserId: a.userId, action: d.decision === 'aprovar' ? 'central_ia.entrega_aprovada' : 'central_ia.entrega_rejeitada', targetType: 'ai_task', targetId: id, metadata: { tipo: t.kind, conferido: !!d.checked }, ip: a.ip });
}

export async function cancelTask(tx: Tx, a: Actor, id: string) {
  const r = await tx`UPDATE ai_tasks SET status = 'cancelada', locked_until = NULL, lock_token = NULL, updated_at = now() WHERE id = ${id} AND status IN ('fila', 'executando', 'bloqueada', 'falhou')`;
  if (!r.count) throw new AppError('conflito', 'Esta tarefa já terminou.');
  await audit(tx, { actorUserId: a.userId, action: 'central_ia.tarefa_cancelada', targetType: 'ai_task', targetId: id, ip: a.ip });
}
/** Volta para a fila na etapa em que parou: o que já foi feito não é refeito nem pago de novo. */
export async function retryTask(tx: Tx, a: Actor, id: string) {
  const r = await tx`UPDATE ai_tasks SET status = 'fila', attempts = 0, available_at = now(), last_error = NULL, updated_at = now() WHERE id = ${id} AND status IN ('falhou', 'bloqueada')`;
  if (!r.count) throw new AppError('conflito', 'Só dá para tentar de novo uma tarefa parada.');
  await audit(tx, { actorUserId: a.userId, action: 'central_ia.tarefa_repetida', targetType: 'ai_task', targetId: id, ip: a.ip });
}

/** Rotinas dos níveis 3 e 4. A chave da semana impede criar duas vezes. */
export async function scheduleRoutines(now = new Date()): Promise<number> {
  return withPlatform(async tx => {
    const s = await centralSettings(tx);
    if (s.paused || s.testMode || s.autonomy < 3) return 0;
    const [w] = await tx`SELECT to_char(${now}::timestamptz AT TIME ZONE 'America/Sao_Paulo', 'IYYY-"S"IW') AS week`;
    const jobs = [{ key: 'funil', kind: 'analise', title: `Revisão do funil ${w.week}`, objective: 'Diga o que os números reais mostram, onde o funil parou e uma única mudança para esta semana.' }];
    if (s.autonomy === 4) for (const [i, theme] of ['uma demonstração de recurso real', 'uma dica de gestão que serve com ou sem a NextMenu', 'uma dúvida comum de dono de restaurante'].entries()) {
      jobs.push({ key: `post${i + 1}`, kind: 'post', title: `Post ${i + 1} da semana ${w.week}`, objective: `Escreva um post do Instagram sobre ${theme}. Escolha um tema que não esteja repetido na memória.` });
    }
    let n = 0;
    for (const j of jobs) if (await createTask(tx, null, j, { dedupeKey: `rotina:${w.week}:${j.key}` })) n++;
    return n;
  });
}

/** Executa etapas até acabar a fila ou o tempo. */
export async function drain(opts: { taskId?: string; budgetMs?: number; maxSteps?: number } = {}) {
  const until = Date.now() + (opts.budgetMs ?? 40_000);
  let steps = 0;
  for (; steps < (opts.maxSteps ?? 12) && Date.now() < until; steps++) {
    const r = await runStep(opts.taskId);
    if (r.idle) return { steps, idle: r.idle };
  }
  return { steps, idle: null };
}

export async function listTasks(tx: Tx, status?: TaskStatus, limit = 50) {
  return tx<Task[]>`SELECT * FROM ai_tasks WHERE ${status ?? null}::text IS NULL OR status = ${status ?? null} ORDER BY created_at DESC LIMIT ${limit}`;
}
export async function taskWithMessages(tx: Tx, id: string) {
  const [task] = await tx<Task[]>`SELECT * FROM ai_tasks WHERE id = ${id}`;
  if (!task) return null;
  const messages = await tx<HubMessage[]>`SELECT * FROM ai_messages WHERE task_id = ${id} ORDER BY id`;
  const [c] = await tx`SELECT coalesce(sum(tokens), 0)::int AS tokens, coalesce(sum(cost_micro_usd), 0)::int AS cost FROM ai_agent_costs WHERE task_id = ${id}`;
  return { task, messages, tokens: c.tokens as number, costMicroUsd: c.cost as number };
}
export async function recentMessages(tx: Tx, limit = 60) {
  return tx<(HubMessage & { title: string; is_test: boolean })[]>`SELECT m.*, t.title, t.is_test FROM ai_messages m JOIN ai_tasks t ON t.id = m.task_id ORDER BY m.id DESC LIMIT ${limit}`;
}
