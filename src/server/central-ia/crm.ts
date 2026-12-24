import 'server-only';
import * as z from 'zod';
import type { Tx } from '../db';
import { audit } from '../audit';
import { AppError } from '../errors';
import { MONTHLY_PLANS } from '@/lib/monthly-pricing';
import { SOURCES, STAGES, stageLabel, type LeadStage } from '@/lib/central-ia/crm';
import type { Actor } from './settings';

export interface Lead {
  id: string; business: string; contact: string | null; phone: string | null; instagram: string | null; city: string | null; segment: string | null;
  source: keyof typeof SOURCES; campaign: string | null; stage: LeadStage; plan_code: string | null; notes: string | null; loss_reason: string | null;
  consent_at: Date | null; opted_out_at: Date | null; next_action: string | null; next_action_on: string | null; created_at: Date; updated_at: Date;
}
const opt = (max: number) => z.string().trim().max(max, `Use até ${max} caracteres.`).optional().transform(v => v || null);

export const leadSchema = z.object({
  business: z.string().trim().min(2, 'Informe o estabelecimento.').max(120),
  contact: opt(120), city: opt(80), segment: opt(60), notes: opt(2000), nextAction: opt(200),
  phone: z.string().optional().transform(v => (v ?? '').replace(/\D/g, '')).transform(v => (v.length === 10 || v.length === 11 ? `55${v}` : v)).refine(v => v === '' || /^\d{12,13}$/.test(v), 'Telefone com DDD.').transform(v => v || null),
  instagram: z.string().trim().optional().transform(v => (v ?? '').replace(/^@/, '').toLowerCase()).refine(v => v === '' || /^[a-z0-9._]{1,30}$/.test(v), 'Informe só o usuário, ex.: @minhaloja.').transform(v => v || null),
  source: z.enum(Object.keys(SOURCES) as [keyof typeof SOURCES, ...(keyof typeof SOURCES)[]], 'Escolha de onde veio.'),
  plan: z.union([z.literal(''), z.enum(MONTHLY_PLANS.map(p => p.code) as [string, ...string[]])]).optional().transform(v => v || null),
  nextActionOn: z.union([z.literal(''), z.iso.date('Data inválida.')]).optional().transform(v => v || null),
  consent: z.literal('on').optional(),
});

export async function saveLead(tx: Tx, a: Actor, input: unknown, id?: string): Promise<string> {
  const d = leadSchema.parse(input);
  const [dup] = await tx`SELECT business FROM sales_leads WHERE (phone = ${d.phone} OR instagram = ${d.instagram}) AND id IS DISTINCT FROM ${id ?? null}::uuid LIMIT 1`;
  if (dup) throw new AppError('conflito', `Já existe um cadastro com este telefone ou Instagram: ${dup.business}.`);
  const row = { business: d.business, contact: d.contact, phone: d.phone, instagram: d.instagram, city: d.city, segment: d.segment, source: d.source, plan_code: d.plan, notes: d.notes, next_action: d.nextAction, next_action_on: d.nextActionOn };
  if (id) {
    const r = await tx`UPDATE sales_leads SET ${tx(row)}, consent_at = CASE WHEN ${!!d.consent} THEN coalesce(consent_at, now()) END, updated_at = now() WHERE id = ${id}`;
    if (!r.count) throw new AppError('nao_encontrado', 'Interessado não encontrado.');
    return id;
  }
  const [r] = await tx<{ id: string }[]>`INSERT INTO sales_leads ${tx({ ...row, consent_at: d.consent ? new Date() : null })} RETURNING id`;
  await event(tx, a, r.id, 'criado', `Origem: ${SOURCES[d.source]}`);
  // Sem nome nem telefone na auditoria (LGPD).
  await audit(tx, { actorUserId: a.userId, action: 'comercial.interessado_criado', targetType: 'sales_lead', targetId: r.id, metadata: { origem: d.source, consentimento: !!d.consent }, ip: a.ip });
  return r.id;
}

const event = (tx: Tx, a: Actor, id: string, kind: string, detail: string) =>
  tx`INSERT INTO sales_lead_events (lead_id, kind, detail, created_by) VALUES (${id}, ${kind}, ${detail.slice(0, 500)}, ${a.userId})`;

export async function moveLead(tx: Tx, a: Actor, id: string, input: unknown) {
  const d = z.object({ stage: z.enum(STAGES.map(s => s[0]) as [LeadStage, ...LeadStage[]]), reason: opt(300) }).parse(input);
  if (d.stage === 'perdido' && !d.reason) throw new AppError('invalido', 'Escreva o motivo da perda.');
  const [cur] = await tx`SELECT stage FROM sales_leads WHERE id = ${id} FOR UPDATE`;
  if (!cur) throw new AppError('nao_encontrado', 'Interessado não encontrado.');
  if (cur.stage === d.stage) return;
  await tx`UPDATE sales_leads SET stage = ${d.stage}, loss_reason = ${d.stage === 'perdido' ? d.reason : null}, updated_at = now() WHERE id = ${id}`;
  await event(tx, a, id, 'etapa', `${stageLabel(cur.stage)} → ${stageLabel(d.stage)}${d.stage === 'perdido' ? `: ${d.reason}` : ''}`);
}
export async function noteLead(tx: Tx, a: Actor, id: string, text: string) {
  const t = z.string().trim().min(2, 'Escreva a anotação.').max(500).parse(text);
  await event(tx, a, id, 'anotacao', t);
}
/** Pediu para parar: nenhum texto de contato é preparado de novo. */
export async function optOutLead(tx: Tx, a: Actor, id: string) {
  await tx`UPDATE sales_leads SET opted_out_at = now(), next_action = NULL, next_action_on = NULL, updated_at = now() WHERE id = ${id} AND opted_out_at IS NULL`;
  await tx`UPDATE ai_tasks SET status = 'cancelada', locked_until = NULL, lock_token = NULL, last_error = 'A pessoa pediu para não receber contato.' WHERE lead_id = ${id} AND status IN ('fila', 'executando', 'bloqueada', 'falhou', 'aguardando_aprovacao')`;
  await event(tx, a, id, 'saida', 'Pediu para não receber contato.');
  await audit(tx, { actorUserId: a.userId, action: 'comercial.contato_encerrado', targetType: 'sales_lead', targetId: id, ip: a.ip });
}
/** Exclusão a pedido da pessoa (LGPD): apaga cadastro e histórico. */
export async function deleteLead(tx: Tx, a: Actor, id: string) {
  await tx`DELETE FROM ai_tasks WHERE lead_id = ${id}`;
  await tx`DELETE FROM sales_leads WHERE id = ${id}`;
  await audit(tx, { actorUserId: a.userId, action: 'comercial.interessado_excluido', targetType: 'sales_lead', targetId: id, ip: a.ip });
}

export const listLeads = (tx: Tx) => tx<Lead[]>`SELECT * FROM sales_leads ORDER BY next_action_on NULLS LAST, updated_at DESC LIMIT 500`;
export async function leadDetail(tx: Tx, id: string) {
  const [lead] = await tx<Lead[]>`SELECT * FROM sales_leads WHERE id = ${id}`;
  if (!lead) return null;
  const events = await tx<{ id: string; kind: string; detail: string; created_at: Date }[]>`SELECT id, kind, detail, created_at FROM sales_lead_events WHERE lead_id = ${id} ORDER BY id DESC LIMIT 100`;
  const tasks = await tx<{ id: string; title: string; status: string }[]>`SELECT id, title, status FROM ai_tasks WHERE lead_id = ${id} ORDER BY created_at DESC LIMIT 20`;
  return { lead, events, tasks };
}
